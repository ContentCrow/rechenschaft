import { beforeEach, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { oeffneDatenbank, type DB } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { firmen, kunden, nutzer, positionen, rechnungen } from './db/schema';
import { loescheKunde } from './kunden';
import {
	anredeVorschlag,
	anzeigeStatus,
	erstelleAngebot,
	holeAngebot,
	kopiereAngebot,
	lehneAngebotAb,
	listeAngebote,
	loescheAngebotsentwurf,
	nimmAngebotAn,
	oeffneAngebotWieder,
	schliesseAngebotAb,
	speichereAngebot,
	angebotDokumentEingabe,
	positionenZuAngebot
} from './angebote';
import { erstelleEntwurf, holeRechnung } from './rechnungen';
import { baueDokument, parsePositionen } from '#lib/domain/rechnung.js';

let db: DB;
let nutzerId: number;
let kundeId: number;

beforeEach(async () => {
	db = oeffneDatenbank(':memory:');
	await richteEin(db, {
		firmenname: 'Muster Design',
		inhaberVorname: 'Erika',
		inhaberNachname: 'Muster',
		email: 'e@example.org',
		passwort: 'x'.repeat(12),
		naechsteRechnungsnummer: 89,
		naechsteKundennummer: 10032,
		kleinunternehmerSeit: '2023-01-01'
	});
	nutzerId = db.select().from(nutzer).get()!.id;
	db.update(firmen).set({ strasse: 'Weg 1', plz: '44793', ort: 'Bochum' }).run();
	kundeId = db
		.insert(kunden)
		.values({
			firmaId: 1,
			nummer: '10012',
			typ: 'privat',
			anrede: 'Herr',
			vorname: 'Andreas',
			nachname: 'Müller',
			strasse: 'Humboldtstraße 9',
			plz: '58452',
			ort: 'Witten'
		})
		.returning()
		.get().id;
});

function befuellen(id: number, datum = '2026-11-02', gueltigBis: string | null = '2026-11-23') {
	const a = holeAngebot(db, 1, id)!;
	const { positionen: pos } = parsePositionen(
		[
			{
				artikelId: null,
				artikelnummer: '',
				bezeichnung: 'SEO-Einrichtung',
				beschreibung: '- RankMath\n- Google Geschäftseintrag',
				menge: '1',
				einheitName: 'pauschal',
				einheitCode: 'C62',
				preis: '250,00',
				rabatt: ''
			}
		],
		true
	);
	speichereAngebot(db, 1, id, {
		kundeId,
		angebotsdatum: datum,
		gueltigBis,
		titel: 'Angebot',
		anrede: a.anrede,
		einleitung: a.einleitung,
		zahlungstext: a.zahlungstext,
		schlusstext: a.schlusstext,
		positionen: pos
	});
}

it('Neues Angebot: Anrede aus dem Kunden, Gültigkeit +14 Tage, Standardtexte', () => {
	const a = erstelleAngebot(db, 1, kundeId);
	expect(a.anrede).toBe('Sehr geehrter Herr Müller,');
	expect(a.status).toBe('entwurf');
	expect(a.gueltigBis! > a.angebotsdatum).toBe(true);
	expect(a.zahlungstext).toContain('Preisänderungen vorbehalten.');
	expect(anredeVorschlag({ anrede: 'Frau', vorname: 'Anja', nachname: 'Feldmann' })).toBe(
		'Sehr geehrte Frau Feldmann,'
	);
	expect(anredeVorschlag(null)).toBe('Sehr geehrte Damen und Herren,');
});

it('Abschließen vergibt 2026-001 ff. und friert ein; Dokument enthält Anrede und Gültigkeit', () => {
	const a = erstelleAngebot(db, 1, kundeId);
	befuellen(a.id);
	const r = schliesseAngebotAb(db, 1, a.id);
	expect(r).toMatchObject({ ok: true, nummer: '2026-001' });
	const b = erstelleAngebot(db, 1, kundeId);
	befuellen(b.id);
	expect(schliesseAngebotAb(db, 1, b.id)).toMatchObject({ nummer: '2026-002' });
	expect(() =>
		speichereAngebot(db, 1, a.id, { ...holeAngebot(db, 1, a.id)!, positionen: [] })
	).toThrow(/kopieren/);
	const dok = baueDokument(angebotDokumentEingabe(db, holeAngebot(db, 1, a.id)!));
	expect(dok.titel).toBe('Angebot');
	expect(dok.info).toContainEqual(['Angebot Nr.', '2026-001']);
	expect(dok.info).toContainEqual(['Kundennummer', '10012']);
	expect(dok.einleitung.startsWith('Sehr geehrter Herr Müller,\n\n')).toBe(true);
	expect(dok.hinweise.at(-1)).toBe('Dieses Angebot ist gültig bis zum 23.11.2026.');
	expect(dok.hinweise[0]).toMatch(/§ 19/);
	expect(dok.schlusstext).toBe('Freundliche Grüße\n{unterschrift}\nErika Muster');
	expect(dok.dateiname).toBe('Angebot-2026-001.pdf');
});

it('Abgelaufen, angenommen mit neuer Rechnung, abgelehnt, wieder geöffnet, kopiert', () => {
	const a = erstelleAngebot(db, 1, kundeId);
	befuellen(a.id, '2026-10-01', '2026-10-15');
	schliesseAngebotAb(db, 1, a.id);
	expect(anzeigeStatus(holeAngebot(db, 1, a.id)!, '2026-11-02')).toBe('abgelaufen');
	expect(() =>
		nimmAngebotAn(db, 1, nutzerId, a.id, { datum: '2026-09-01', rechnung: 'neu' })
	).toThrow();
	const rid = nimmAngebotAn(db, 1, nutzerId, a.id, { datum: '2026-10-10', rechnung: 'neu' });
	const angenommen = holeAngebot(db, 1, a.id)!;
	expect([angenommen.status, angenommen.angenommenAm, angenommen.rechnungId]).toEqual([
		'angenommen',
		'2026-10-10',
		rid
	]);
	const r = holeRechnung(db, 1, rid)!;
	expect(r.status).toBe('entwurf');
	expect(r.einleitung).toContain('Gemäß unserem Angebot Nr. 2026-001 vom 01.10.2026.');
	const pos = db.select().from(positionen).where(eq(positionen.rechnungId, rid)).all();
	expect(pos.map((p) => [p.bezeichnung, p.einzelpreisCent])).toEqual([['SEO-Einrichtung', 25000]]);
	expect(listeAngebote(db, 1)[0]).toMatchObject({
		anzeigeStatus: 'angenommen',
		rechnungNummer: 'Entwurf'
	});
	// zurück auf offen, dann ablehnen
	oeffneAngebotWieder(db, 1, a.id);
	expect(holeAngebot(db, 1, a.id)!.status).toBe('offen');
	lehneAngebotAb(db, 1, a.id, '2026-10-12', 'zu teuer');
	expect(holeAngebot(db, 1, a.id)).toMatchObject({ status: 'abgelehnt', notiz: 'zu teuer' });
	// Kopie ist ein neuer Entwurf mit denselben Positionen
	const k = kopiereAngebot(db, 1, a.id);
	expect(holeAngebot(db, 1, k)!.status).toBe('entwurf');
	expect(positionenZuAngebot(db, k)).toHaveLength(1);
	expect(() => loescheAngebotsentwurf(db, 1, a.id)).toThrow();
	loescheAngebotsentwurf(db, 1, k);
	expect(holeAngebot(db, 1, k)).toBeUndefined();
});

it('Annahme mit vorhandener Rechnung verknüpfen', () => {
	const a = erstelleAngebot(db, 1, kundeId);
	befuellen(a.id);
	schliesseAngebotAb(db, 1, a.id);
	const andere = erstelleAngebot(db, 1, kundeId);
	befuellen(andere.id);
	schliesseAngebotAb(db, 1, andere.id);
	const rid = nimmAngebotAn(db, 1, nutzerId, andere.id, { datum: '2026-11-03', rechnung: 'neu' });
	nimmAngebotAn(db, 1, nutzerId, a.id, { datum: '2026-11-03', rechnung: rid });
	expect(holeAngebot(db, 1, a.id)!.rechnungId).toBe(rid);
});

it('Annahme scheitert ganz oder gar nicht; Rechnungen anderer Kunden werden abgelehnt', () => {
	const a = erstelleAngebot(db, 1, kundeId);
	befuellen(a.id);
	schliesseAngebotAb(db, 1, a.id);
	const fremd = db
		.insert(kunden)
		.values({ firmaId: 1, nummer: '10013', typ: 'firma', firmenname: 'Beispiel GmbH' })
		.returning()
		.get().id;
	const r = erstelleEntwurf(db, 1, nutzerId, fremd);
	const annehmen = (rechnung: 'neu' | number) =>
		nimmAngebotAn(db, 1, nutzerId, a.id, { datum: '2026-11-03', rechnung });
	const offen = () => {
		const x = holeAngebot(db, 1, a.id)!;
		return [x.status, x.angenommenAm, x.rechnungId];
	};
	const vorher = offen();
	expect(() => annehmen(r.id)).toThrow(/anderen Kunden/);
	expect(offen()).toEqual(vorher);
	expect(() => annehmen(9999)).toThrow(/nicht gefunden/);
	expect(offen()).toEqual(vorher);

	// Bricht das Anlegen der Rechnung mittendrin ab, bleibt auch kein leerer Entwurf zurück
	db.$client.exec(
		"CREATE TRIGGER stoerung BEFORE INSERT ON positionen BEGIN SELECT RAISE(ABORT, 'Störung'); END"
	);
	const anzahl = db.select().from(rechnungen).all().length;
	expect(() => annehmen('neu')).toThrow();
	expect(offen()).toEqual(vorher);
	expect(db.select().from(rechnungen).all()).toHaveLength(anzahl);
	db.$client.exec('DROP TRIGGER stoerung');
	expect(holeRechnung(db, 1, annehmen('neu'))!.kundeId).toBe(kundeId);
});

it('Kunde mit Angebot lässt sich nicht löschen, mit verständlicher Meldung', () => {
	erstelleAngebot(db, 1, kundeId);
	expect(() => loescheKunde(db, 1, kundeId)).toThrow(/hat Angebote und kann nur archiviert/);
});
