import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { dateien, firmen, kunden, nummernkreise, nutzer, positionen } from './db/schema';
import {
	erstelleEntwurf,
	holeRechnung,
	markiereAusgegeben,
	nimmAbschlussZurueck,
	pruefeZuruecknehmen,
	schliesseAb,
	speichereEntwurf
} from './rechnungen';
import { schliesseRechnungAb, setzeAbschluesseFort } from './abschluss';
import { leseDatei } from './dateien';
import { parsePositionen } from '#lib/domain/rechnung.js';

async function aufbau() {
	const db = oeffneDatenbank(':memory:');
	await richteEin(db, {
		firmenname: 'Beispiel GmbH',
		inhaberVorname: 'Erika',
		inhaberNachname: 'Muster',
		email: 'erika@example.org',
		passwort: 'x'.repeat(12),
		naechsteRechnungsnummer: 1,
		naechsteKundennummer: 10000,
		kleinunternehmerSeit: '2023-01-01'
	});
	const basis = mkdtempSync(join(tmpdir(), 'rs-abschluss-'));
	const nutzerId = db.select().from(nutzer).get()!.id;
	db.update(firmen)
		.set({
			strasse: 'Musterweg 1',
			plz: '12345',
			ort: 'Musterstadt',
			iban: 'DE89 3704 0044 0532 0130 00',
			telefon: '01234 5678',
			steuernummer: '123/456/78901',
			deaktivierteModule: null
		})
		.run();
	const kundeId = db
		.insert(kunden)
		.values({
			firmaId: 1,
			nummer: '10001',
			typ: 'firma',
			firmenname: 'Kundin AG',
			strasse: 'Allee 2',
			plz: '12345',
			ort: 'Musterstadt',
			email: 'buchhaltung@example.org'
		})
		.returning()
		.get().id;
	const entwurf = (titel = 'Rechnung') => {
		const e = erstelleEntwurf(db, 1, nutzerId);
		const { positionen: pos } = parsePositionen(
			[
				{
					artikelId: null,
					artikelnummer: '',
					bezeichnung: 'Beratung',
					beschreibung: '',
					menge: '2',
					einheitName: 'Std.',
					einheitCode: 'HUR',
					preis: '90',
					rabatt: ''
				}
			],
			true
		);
		speichereEntwurf(db, 1, e.id, {
			kundeId,
			rechnungsdatum: '2026-11-02',
			leistungVon: '2026-11-01',
			leistungBis: '2026-11-01',
			zahlungsbedingungId: 1,
			titel,
			einleitung: '',
			schlusstext: '',
			positionen: pos,
			eRechnung: true
		});
		return e.id;
	};
	const naechsteNr = () =>
		db
			.select()
			.from(nummernkreise)
			.where(and(eq(nummernkreise.firmaId, 1), eq(nummernkreise.dokumenttyp, 'rechnung')))
			.get()!.naechsteNr;
	return { db, basis, nutzerId, entwurf, naechsteNr };
}

describe('Rechnungsabschluss als ein Vorgang', () => {
	it('archiviert die E-Rechnung zusammen mit der Nummer', async () => {
		const { db, basis, nutzerId, entwurf } = await aufbau();
		const id = entwurf();
		const e = schliesseRechnungAb(db, basis, 1, id, nutzerId);
		expect(e).toMatchObject({ ok: true, nummer: '0001', wiederholt: false });
		const r = holeRechnung(db, 1, id)!;
		expect(r.status).toBe('offen');
		expect(r.xmlDateiId).not.toBeNull();
		expect(leseDatei(db, basis, r.xmlDateiId!).inhalt.toString('utf8')).toContain('0001');
	});

	it('bricht der Vorgang ab, bleibt der Entwurf ohne Nummer – der nächste Versuch bekommt dieselbe', async () => {
		const { db, basis, nutzerId, entwurf, naechsteNr } = await aufbau();
		const id = entwurf();
		const vorher = naechsteNr();
		// Ablage nicht beschreibbar (eine Datei, wo ein Ordner sein müsste): Archivieren scheitert
		const kaputt = join(basis, 'keinordner');
		writeFileSync(kaputt, '');
		expect(() => schliesseRechnungAb(db, kaputt, 1, id, nutzerId)).toThrow();
		const r = holeRechnung(db, 1, id)!;
		expect(r).toMatchObject({ status: 'entwurf', nummer: null, xmlDateiId: null });
		expect(naechsteNr()).toBe(vorher);
		expect(db.select().from(dateien).all()).toHaveLength(0);
		expect(schliesseRechnungAb(db, basis, 1, id, nutzerId)).toMatchObject({
			ok: true,
			nummer: '0001'
		});
	});

	it('liefert bei Wiederholung mit derselben Kennung genau ein Ergebnis', async () => {
		const { db, basis, nutzerId, entwurf, naechsteNr } = await aufbau();
		const id = entwurf();
		const erst = schliesseRechnungAb(db, basis, 1, id, nutzerId, 'vorgang-1');
		const nochmal = schliesseRechnungAb(db, basis, 1, id, nutzerId, 'vorgang-1');
		expect(erst).toMatchObject({ ok: true, nummer: '0001', wiederholt: false });
		expect(nochmal).toMatchObject({ ok: true, nummer: '0001', wiederholt: true });
		expect(naechsteNr()).toBe(2);
		expect(db.select().from(dateien).all()).toHaveLength(1);
		// Ohne oder mit anderer Kennung: ehrlich „bereits abgeschlossen“
		expect(schliesseRechnungAb(db, basis, 1, id, nutzerId, 'vorgang-2')).toMatchObject({
			ok: false,
			fehler: ['Die Rechnung ist bereits abgeschlossen.']
		});
		expect(schliesseRechnungAb(db, basis, 1, id, nutzerId)).toMatchObject({ ok: false });
	});

	it('zieht beim Start fehlende E-Rechnungen nach, ohne Nummern neu zu vergeben', async () => {
		const { db, basis, nutzerId, entwurf, naechsteNr } = await aufbau();
		const id = entwurf();
		// Stand wie nach dem früheren Abbruch: Nummer vergeben, XML fehlt
		expect(schliesseAb(db, 1, id, nutzerId)).toMatchObject({ ok: true, nummer: '0001' });
		expect(holeRechnung(db, 1, id)!.xmlDateiId).toBeNull();
		expect(setzeAbschluesseFort(db, basis)).toBe(1);
		const r = holeRechnung(db, 1, id)!;
		expect(r.nummer).toBe('0001');
		expect(r.xmlDateiId).not.toBeNull();
		expect(naechsteNr()).toBe(2);
		expect(setzeAbschluesseFort(db, basis)).toBe(0);
	});

	it('Rücknahme verwirft das unabgerufene XML; der neue Abschluss erzeugt es frisch', async () => {
		const { db, basis, nutzerId, entwurf } = await aufbau();
		const id = entwurf();
		schliesseRechnungAb(db, basis, 1, id, nutzerId);
		const altesXml = holeRechnung(db, 1, id)!.xmlDateiId!;
		expect(pruefeZuruecknehmen(db, 1, holeRechnung(db, 1, id)!)).toBeNull();
		nimmAbschlussZurueck(db, 1, id, nutzerId);
		const zurueck = holeRechnung(db, 1, id)!;
		expect(zurueck).toMatchObject({ status: 'entwurf', xmlDateiId: null, abschlussVorgang: null });
		expect(db.select().from(dateien).where(eq(dateien.id, altesXml)).get()).toBeUndefined();

		// Nach einer Änderung muss das neue XML den neuen Stand zeigen, nicht das verworfene
		db.update(positionen)
			.set({ bezeichnung: 'Beratung (korrigiert)' })
			.where(eq(positionen.rechnungId, id))
			.run();
		expect(schliesseRechnungAb(db, basis, 1, id, nutzerId)).toMatchObject({
			ok: true,
			nummer: '0001'
		});
		const neu = holeRechnung(db, 1, id)!.xmlDateiId!;
		expect(neu).not.toBe(altesXml);
		expect(leseDatei(db, basis, neu).inhalt.toString('utf8')).toContain('Beratung (korrigiert)');
	});

	it('nach dem Abruf von PDF oder XML ist nur noch Storno möglich', async () => {
		const { db, basis, nutzerId, entwurf } = await aufbau();
		const id = entwurf();
		schliesseRechnungAb(db, basis, 1, id, nutzerId);
		markiereAusgegeben(db, id);
		const r = holeRechnung(db, 1, id)!;
		expect(r.ausgegebenAm).toBeInstanceOf(Date);
		expect(pruefeZuruecknehmen(db, 1, r)).toMatch(/bereits ausgegeben/);
		expect(() => nimmAbschlussZurueck(db, 1, id, nutzerId)).toThrow(/stornieren/);
		// Ein zweiter Abruf ändert den Zeitpunkt nicht
		markiereAusgegeben(db, id);
		expect(holeRechnung(db, 1, id)!.ausgegebenAm).toEqual(r.ausgegebenAm);
	});
});
