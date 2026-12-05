import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { PDFDocument } from 'pdf-lib';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { firmen, kunden, nutzer } from './db/schema';
import {
	erstelleEntwurf,
	holeRechnung,
	schliesseAb,
	speichereEntwurf,
	storniere
} from './rechnungen';
import { bettePdfEin, pruefeERechnungZu, sichereXRechnung } from './xrechnung';
import { erkenneERechnung, leseERechnungXml } from './erechnung';
import { parsePositionen } from '#lib/domain/rechnung.js';
import { betrag } from '#lib/domain/xrechnung.js';

async function aufbau() {
	const db = oeffneDatenbank(':memory:');
	await richteEin(db, {
		firmenname: 'Muster Design',
		inhaberVorname: 'Erika',
		inhaberNachname: 'Muster',
		email: 'erika@example.org',
		passwort: 'x'.repeat(12),
		naechsteRechnungsnummer: 1,
		naechsteKundennummer: 10000,
		kleinunternehmerSeit: '2023-01-01'
	});
	const basis = mkdtempSync(join(tmpdir(), 'rs-xr-'));
	const nutzerId = db.select().from(nutzer).get()!.id;
	db.update(firmen)
		.set({
			strasse: 'Weg 1',
			plz: '44793',
			ort: 'Bochum',
			iban: 'DE89 3704 0044 0532 0130 00',
			deaktivierteModule: null // alle Funktionen an (neue Konten haben E-Rechnung aus)
		})
		.run();
	const kundeId = db
		.insert(kunden)
		.values({
			firmaId: 1,
			nummer: '10001',
			typ: 'firma',
			firmenname: 'Kunde & Co. <GmbH>',
			strasse: 'Allee 25',
			plz: '44789',
			ort: 'Bochum'
		})
		.returning()
		.get().id;
	const e = erstelleEntwurf(db, 1, nutzerId);
	const { positionen } = parsePositionen(
		[
			{
				artikelId: null,
				artikelnummer: 'WS-1',
				bezeichnung: 'Workshop',
				beschreibung: 'Einführung',
				menge: '1,5',
				einheitName: 'Std.',
				einheitCode: 'HUR',
				preis: '80',
				rabatt: '10'
			},
			{
				artikelId: null,
				artikelnummer: '',
				bezeichnung: 'Material',
				beschreibung: '',
				menge: '1',
				einheitName: 'pauschal',
				einheitCode: 'LS',
				preis: '25,50',
				rabatt: ''
			}
		],
		true
	);
	speichereEntwurf(db, 1, e.id, {
		kundeId,
		rechnungsdatum: '2026-10-31',
		leistungVon: '2026-10-01',
		leistungBis: '2026-10-31',
		zahlungsbedingungId: 1,
		titel: 'Rechnung',
		einleitung: '',
		schlusstext: '',
		positionen,
		eRechnung: true
	});
	return { db, basis, nutzerId, kundeId, id: e.id };
}

describe('E-Rechnung ausstellen (XRechnung CII)', () => {
	it('verlangt die zusätzlichen Pflichtangaben', async () => {
		const { db, id, kundeId } = await aufbau();
		const fehler = pruefeERechnungZu(db, holeRechnung(db, 1, id)!).fehler.join(' ');
		expect(fehler).toMatch(/Telefon/);
		expect(fehler).toMatch(/Steuernummer/);
		expect(fehler).toMatch(/Beim Kunden fehlt E-Mail/);
		db.update(firmen).set({ telefon: '0234 123', steuernummer: '350/123/45678' }).run();
		db.update(kunden).set({ email: 'buch@kunde.example' }).where(eq(kunden.id, kundeId)).run();
		expect(pruefeERechnungZu(db, holeRechnung(db, 1, id)!).fehler).toEqual([]);
	});

	it('erzeugt beim ersten Abruf ein XML, archiviert es und liefert danach dieselbe Datei', async () => {
		const { db, basis, nutzerId, id, kundeId } = await aufbau();
		db.update(firmen).set({ telefon: '0234 123', steuernummer: '350/123/45678' }).run();
		db.update(kunden).set({ email: 'buch@kunde.example' }).where(eq(kunden.id, kundeId)).run();
		expect(schliesseAb(db, 1, id, nutzerId).ok).toBe(true);
		const r = holeRechnung(db, 1, id)!;
		const x = sichereXRechnung(db, basis, r, nutzerId)!;
		expect(x).not.toBeNull();
		const text = x.inhalt.toString('utf8');
		expect(text).toContain('xrechnung_3.0');
		expect(text).toContain('Kunde &amp; Co. &lt;GmbH&gt;');
		expect(text).toContain('<ram:CategoryCode>E</ram:CategoryCode>');
		expect(text).toContain('Kleinunternehmer gemäß § 19 UStG');
		expect(text).toContain('schemeID="FC">350/123/45678');
		// BR-CO-26: ohne USt-IdNr. Steuernummer als Verkäuferkennung (BT-29)
		expect(text).toContain('<ram:SellerTradeParty><ram:ID>350/123/45678</ram:ID>');

		const gelesen = leseERechnungXml(x.inhalt);
		// 1,5 × 80 € − 10 % = 108,00 €; + 25,50 € = 133,50 €
		expect(gelesen).toMatchObject({
			nummer: r.nummer,
			datum: '2026-10-31',
			leistungVon: '2026-10-01',
			leistungBis: '2026-10-31',
			nettoCent: 13350,
			steuerCent: 0,
			bruttoCent: 13350,
			zahlbetragCent: 13350,
			ibans: ['DE89370400440532013000']
		});
		expect(gelesen.bruttoCent).toBe(r.summeBruttoCent);
		expect(gelesen.verkaeufer).toMatchObject({ name: 'Muster Design', plz: '44793' });
		expect(gelesen.kaeufer).toMatchObject({
			name: 'Kunde & Co. <GmbH>',
			email: 'buch@kunde.example'
		});
		expect(gelesen.positionen[0]).toMatchObject({
			menge: '1.5',
			einheit: 'HUR',
			preisCent: 7200,
			nettoCent: 10800
		});
		expect(gelesen.steuern).toEqual([
			{ satzHs: 0, kategorie: 'E', basisCent: 13350, betragCent: 0 }
		]);

		// zweiter Abruf: archivierte Datei, kein neues XML
		const r2 = holeRechnung(db, 1, id)!;
		expect(r2.xmlDateiId).toBe(x.dateiId);
		expect(sichereXRechnung(db, basis, r2, nutzerId)!.inhalt.equals(x.inhalt)).toBe(true);

		// ins PDF eingebettet und von der Empfangsseite wiedergefunden
		const leer = await PDFDocument.create();
		leer.addPage();
		const pdf = await bettePdfEin(Buffer.from(await leer.save()), x.inhalt);
		const fund = await erkenneERechnung(pdf, 'application/pdf');
		expect(fund).toMatchObject({ quelle: 'pdf', anhang: 'xrechnung.xml' });
		expect(fund && 'rechnung' in fund && fund.rechnung.nummer).toBe(r.nummer);

		// Storno: Typ 384 mit Verweis auf das Original, negative Beträge, positive Preise
		const s = storniere(db, 1, id, 'Fehler', nutzerId);
		const sr = holeRechnung(db, 1, s.id)!;
		expect(sr.eRechnung).toBe(true);
		const sx = sichereXRechnung(db, basis, sr, nutzerId)!.inhalt.toString('utf8');
		expect(sx).toContain('<ram:TypeCode>384</ram:TypeCode>');
		expect(sx).toContain(`<ram:IssuerAssignedID>${r.nummer}</ram:IssuerAssignedID>`);
		const sg = leseERechnungXml(sx);
		expect(sg.bruttoCent).toBe(-13350);
		expect(sg.positionen[0]).toMatchObject({ menge: '-1.5', preisCent: 7200 });
	});

	it('global abgeschaltet: kein XML für neue E-Rechnungen', async () => {
		const { db, basis, nutzerId, id } = await aufbau();
		db.update(firmen)
			.set({ deaktivierteModule: ['erechnung'] })
			.run();
		expect(pruefeERechnungZu(db, holeRechnung(db, 1, id)!).fehler).toEqual([]);
		schliesseAb(db, 1, id, nutzerId);
		expect(sichereXRechnung(db, basis, holeRechnung(db, 1, id)!, nutzerId)).toBeNull();
	});

	it('Beträge im XML-Format', () => {
		expect(betrag(13350)).toBe('133.50');
		expect(betrag(-5)).toBe('-0.05');
		expect(betrag(0)).toBe('0.00');
	});
});

// Beispiel-E-Rechnungen (erfundene Daten) zum Prüfen mit einem externen Validator schreiben:
// ERECHNUNG_BEISPIELE_AUSGABE=/pfad npx vitest --run xrechnung
const AUSGABE = process.env.ERECHNUNG_BEISPIELE_AUSGABE;
describe.skipIf(!AUSGABE)('Beispiele für den Validator schreiben (nur lokal)', () => {
	it('Kleinunternehmer, Storno, Regelbesteuerung, Privatkunde', async () => {
		const { writeFileSync, mkdirSync } = await import('node:fs');
		mkdirSync(AUSGABE!, { recursive: true });
		const schreibe = (name: string, x: { inhalt: Buffer } | null) =>
			writeFileSync(join(AUSGABE!, name), x!.inhalt);

		// 1) Kleinunternehmer mit Rabatt und Leistungszeitraum; 2) Storno dazu
		const a = await aufbau();
		a.db.update(firmen).set({ telefon: '0234 123', steuernummer: '350/123/45678' }).run();
		a.db.update(kunden).set({ email: 'buch@kunde.example' }).where(eq(kunden.id, a.kundeId)).run();
		schliesseAb(a.db, 1, a.id, a.nutzerId);
		schreibe(
			'1-kleinunternehmer.xml',
			sichereXRechnung(a.db, a.basis, holeRechnung(a.db, 1, a.id)!, null)
		);
		const s = storniere(a.db, 1, a.id, 'Fehler', a.nutzerId);
		schreibe('2-storno.xml', sichereXRechnung(a.db, a.basis, holeRechnung(a.db, 1, s.id)!, null));

		// 3) Regelbesteuert mit 19 % und 7 %, USt-IdNr. statt Steuernummer
		const b = await aufbau();
		b.db.$client.prepare('DELETE FROM steuerstatus').run();
		b.db.$client
			.prepare(
				"INSERT INTO steuerstatus (firma_id, art, versteuerung, gueltig_ab) VALUES (1, 'regelbesteuert', 'ist', '2020-01-01')"
			)
			.run();
		b.db.update(firmen).set({ telefon: '0234 123', ustIdnr: 'DE123456789' }).run();
		b.db.update(kunden).set({ email: 'buch@kunde.example' }).where(eq(kunden.id, b.kundeId)).run();
		const { positionen } = parsePositionen(
			[
				{
					artikelId: null,
					artikelnummer: '',
					bezeichnung: 'Beratung',
					beschreibung: '',
					menge: '3',
					einheitName: 'Std.',
					einheitCode: 'HUR',
					preis: '95',
					rabatt: ''
				},
				{
					artikelId: null,
					artikelnummer: '',
					bezeichnung: 'Fachbuch',
					beschreibung: '',
					menge: '2',
					einheitName: 'Stk.',
					einheitCode: 'H87',
					preis: '24,90',
					rabatt: '5'
				}
			],
			false
		);
		positionen[1].steuersatzHundertstel = 700;
		speichereEntwurf(b.db, 1, b.id, {
			kundeId: b.kundeId,
			rechnungsdatum: '2026-10-31',
			leistungVon: '2026-10-15',
			leistungBis: null,
			zahlungsbedingungId: 1,
			titel: 'Rechnung',
			einleitung: '',
			schlusstext: '',
			positionen,
			eRechnung: true
		});
		expect(schliesseAb(b.db, 1, b.id, b.nutzerId).ok).toBe(true);
		schreibe(
			'3-regelbesteuert.xml',
			sichereXRechnung(b.db, b.basis, holeRechnung(b.db, 1, b.id)!, null)
		);

		// 4) Privatkunde, ein Leistungstag
		const c = await aufbau();
		c.db.update(firmen).set({ telefon: '0234 123', steuernummer: '350/123/45678' }).run();
		c.db
			.update(kunden)
			.set({
				typ: 'privat',
				firmenname: '',
				vorname: 'Max',
				nachname: 'Mustermann',
				email: 'max@example.org'
			})
			.where(eq(kunden.id, c.kundeId))
			.run();
		const r = holeRechnung(c.db, 1, c.id)!;
		c.db.$client
			.prepare(
				"UPDATE rechnungen SET leistung_von = '2026-10-20', leistung_bis = NULL WHERE id = ?"
			)
			.run(r.id);
		schliesseAb(c.db, 1, c.id, c.nutzerId);
		schreibe(
			'4-privatkunde.xml',
			sichereXRechnung(c.db, c.basis, holeRechnung(c.db, 1, c.id)!, null)
		);
	});
});
