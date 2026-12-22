import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { oeffneDatenbank, type DB } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { firmen, kunden, nutzer } from './db/schema';
import {
	AktionNichtMoeglich,
	beginneAusgabe,
	dokumentEingabe,
	erfasseErstattung,
	erfasseZahlung,
	erstelleEntwurf,
	holeRechnung,
	kopiere,
	listeRechnungen,
	loescheEntwurf,
	loescheZahlung,
	NichtBearbeitbarFehler,
	offeneErstattungCent,
	nimmAbschlussZurueck,
	positionenZu,
	pruefeZuruecknehmen,
	schliesseAb,
	speichereEntwurf,
	storniere,
	stornoZu,
	ZahlungBestaetigen,
	zahlungenZu
} from './rechnungen';
import { rechnungen as rTab } from './db/schema';
import { euerBericht } from './euer';
import { datevBuchungen, leseDatevEinstellungen } from './datevExport';
import { parsePositionen, baueDokument } from '#lib/domain/rechnung.js';

let db: DB;
let firmaId: number;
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
	firmaId = 1;
	nutzerId = db.select().from(nutzer).get()!.id;
	db.update(firmen)
		.set({
			strasse: 'Weg 1',
			plz: '44793',
			ort: 'Bochum',
			steuernummer: '306/0000/0000',
			iban: 'DE89 3704 0044 0532 0130 00'
		})
		.run();
	kundeId = db
		.insert(kunden)
		.values({
			firmaId,
			nummer: '10027',
			typ: 'firma',
			firmenname: 'Beispiel Kultur gGmbH',
			strasse: 'Allee 25',
			plz: '44789',
			ort: 'Bochum'
		})
		.returning()
		.get().id;
});

function befuellen(id: number, preis = '2.000') {
	const { positionen } = parsePositionen(
		[
			{
				artikelId: null,
				artikelnummer: '',
				bezeichnung: 'Workshop',
				beschreibung: '- Punkt',
				menge: '1',
				einheitName: 'Stk.',
				einheitCode: 'H87',
				preis,
				rabatt: ''
			}
		],
		true
	);
	speichereEntwurf(db, firmaId, id, {
		kundeId,
		rechnungsdatum: '2026-10-31',
		leistungVon: null,
		leistungBis: null,
		zahlungsbedingungId: 1,
		titel: 'Rechnung',
		einleitung: 'Danke.',
		schlusstext: '',
		positionen
	});
}

describe('Rechnungs-Lebenszyklus', () => {
	it('Entwurf → Abschluss mit Nummer, Fälligkeit und eingefrorenen Daten', () => {
		const e = erstelleEntwurf(db, firmaId, nutzerId);
		expect(e.nummer).toBeNull();
		befuellen(e.id);
		const r = schliesseAb(db, firmaId, e.id, nutzerId);
		expect(r).toMatchObject({ ok: true, nummer: '0089' });
		const ab = holeRechnung(db, firmaId, e.id)!;
		expect(ab).toMatchObject({ status: 'offen', faelligAm: '2026-11-14', summeBruttoCent: 200000 });

		// Spätere Änderungen an Firma/Kunde ändern die abgeschlossene Rechnung NICHT
		db.update(firmen).set({ iban: 'DE02 1203 0000 0000 2020 51', strasse: 'Neue Straße 9' }).run();
		db.update(kunden).set({ firmenname: 'Umbenannt GmbH' }).where(eq(kunden.id, kundeId)).run();
		const dok = baueDokument(dokumentEingabe(db, holeRechnung(db, firmaId, e.id)!));
		expect(dok.empfaenger[0]).toBe('Beispiel Kultur gGmbH');
		expect(dok.absenderzeile).toContain('Weg 1');

		// Keine Änderung, kein zweiter Abschluss, kein Löschen
		expect(() => befuellen(e.id)).toThrow(NichtBearbeitbarFehler);
		expect(() => schliesseAb(db, firmaId, e.id, nutzerId)).toThrow(NichtBearbeitbarFehler);
		expect(() => loescheEntwurf(db, firmaId, e.id)).toThrow(NichtBearbeitbarFehler);

		// Nächste Rechnung bekommt 0090, Entwürfe verbrauchen keine Nummer
		const e2 = erstelleEntwurf(db, firmaId, nutzerId);
		const e3 = erstelleEntwurf(db, firmaId, nutzerId);
		loescheEntwurf(db, firmaId, e2.id);
		befuellen(e3.id);
		expect(schliesseAb(db, firmaId, e3.id, nutzerId)).toMatchObject({ nummer: '0090' });
	});

	it('verweigert Abschluss ohne Kunde und Positionen', () => {
		const e = erstelleEntwurf(db, firmaId, nutzerId);
		const r = schliesseAb(db, firmaId, e.id, nutzerId);
		expect(r.ok).toBe(false);
		expect(holeRechnung(db, firmaId, e.id)!.nummer).toBeNull();
	});

	it('Liste: überfällig wird berechnet', () => {
		const e = erstelleEntwurf(db, firmaId, nutzerId);
		befuellen(e.id);
		schliesseAb(db, firmaId, e.id, nutzerId);
		const [z] = listeRechnungen(db, firmaId, '2026-11-20');
		expect(z).toMatchObject({
			kundeName: 'Beispiel Kultur gGmbH',
			ueberfaellig: true,
			offenCent: 200000
		});
		expect(listeRechnungen(db, firmaId, '2026-11-10')[0].ueberfaellig).toBe(false);
	});
});

describe('Zahlung, Storno, Kopie, Zurücknehmen', () => {
	function abgeschlossen() {
		const e = erstelleEntwurf(db, firmaId, nutzerId);
		befuellen(e.id);
		schliesseAb(db, firmaId, e.id, nutzerId);
		return holeRechnung(db, firmaId, e.id)!;
	}

	it('Teil- und Restzahlung setzen den Status', () => {
		const r = abgeschlossen();
		expect(
			erfasseZahlung(
				db,
				firmaId,
				r.id,
				{ datum: '2026-11-05', betragCent: 50000, notiz: '' },
				nutzerId
			).status
		).toBe('offen');
		expect(listeRechnungen(db, firmaId)[0].offenCent).toBe(150000);
		expect(
			erfasseZahlung(
				db,
				firmaId,
				r.id,
				{ datum: '2026-11-10', betragCent: 150000, notiz: '' },
				nutzerId
			).status
		).toBe('bezahlt');
		const z = db.select().from(rTab).all();
		expect(z[0].status).toBe('bezahlt');
		expect(() =>
			erfasseZahlung(db, firmaId, r.id, { datum: '2026-11-10', betragCent: 0, notiz: '' }, nutzerId)
		).toThrow(AktionNichtMoeglich);
	});

	it('doppelt gesendete Zahlung bucht nur einmal, geänderte Angaben werden abgelehnt', () => {
		const r = abgeschlossen();
		const z = { datum: '2026-11-05', betragCent: 50000, notiz: '' };
		const vorgang = 'a-1';
		expect(erfasseZahlung(db, firmaId, r.id, z, nutzerId, { vorgang })).toMatchObject({
			bezahltCent: 50000,
			wiederholt: false
		});
		expect(erfasseZahlung(db, firmaId, r.id, z, nutzerId, { vorgang })).toMatchObject({
			bezahltCent: 50000,
			status: 'offen',
			wiederholt: true
		});
		expect(zahlungenZu(db, r.id)).toHaveLength(1);
		expect(() =>
			erfasseZahlung(db, firmaId, r.id, { ...z, betragCent: 60000 }, nutzerId, { vorgang })
		).toThrow(/anderen Angaben/);
		// dieselbe Kennung bei einer anderen Rechnung ist ebenfalls keine Wiederholung
		const b = abgeschlossen();
		expect(() => erfasseZahlung(db, firmaId, b.id, z, nutzerId, { vorgang })).toThrow(
			/anderen Angaben/
		);
		expect(zahlungenZu(db, b.id)).toHaveLength(0);
	});

	it('Überzahlung und gleiche zweite Zahlung nur nach Bestätigung', () => {
		const r = abgeschlossen();
		const z = { datum: '2026-11-05', betragCent: 50000, notiz: '' };
		erfasseZahlung(db, firmaId, r.id, z, nutzerId, { vorgang: 'b-1' });
		expect(() => erfasseZahlung(db, firmaId, r.id, z, nutzerId, { vorgang: 'b-2' })).toThrow(
			ZahlungBestaetigen
		);
		const zuViel = { datum: '2026-11-06', betragCent: 160000, notiz: '' };
		expect(() => erfasseZahlung(db, firmaId, r.id, zuViel, nutzerId)).toThrow(/100,00 € mehr/);
		expect(zahlungenZu(db, r.id)).toHaveLength(1);
		expect(erfasseZahlung(db, firmaId, r.id, zuViel, nutzerId, { bestaetigt: true })).toMatchObject(
			{ status: 'bezahlt', bezahltCent: 210000 }
		);
	});

	it('Zahlung löschen ohne Treffer ändert nichts, auch keinen Entwurf', () => {
		const e = erstelleEntwurf(db, firmaId, nutzerId);
		befuellen(e.id);
		expect(() => loescheZahlung(db, firmaId, e.id, 999, nutzerId)).toThrow(AktionNichtMoeglich);
		expect(holeRechnung(db, firmaId, e.id)).toMatchObject({ status: 'entwurf', nummer: null });
		const r = abgeschlossen();
		erfasseZahlung(
			db,
			firmaId,
			r.id,
			{ datum: '2026-11-05', betragCent: 200000, notiz: '' },
			nutzerId
		);
		expect(() => loescheZahlung(db, firmaId, r.id, 999, nutzerId)).toThrow(/nicht \(mehr\)/);
		expect(holeRechnung(db, firmaId, r.id)!.status).toBe('bezahlt');
		loescheZahlung(db, firmaId, r.id, zahlungenZu(db, r.id)[0].id, nutzerId);
		expect(holeRechnung(db, firmaId, r.id)!.status).toBe('offen');
	});

	it('Storno: Nummer -S, negative Beträge, Original storniert, kein zweites Storno', () => {
		const r = abgeschlossen();
		const s = storniere(db, firmaId, r.id, 'Adresse falsch', nutzerId);
		expect(s).toMatchObject({
			nummer: '0089-S',
			typ: 'storno',
			summeBruttoCent: -200000,
			stornoZuId: r.id,
			stornogrund: 'Adresse falsch'
		});
		expect(positionenZu(db, s.id)[0].gesamtNettoCent).toBe(-200000);
		expect(holeRechnung(db, firmaId, r.id)!.status).toBe('storniert');
		expect(stornoZu(db, firmaId, r.id)!.id).toBe(s.id);
		expect(() => storniere(db, firmaId, r.id, '', nutzerId)).toThrow(AktionNichtMoeglich);
		// Nummernkreis unberührt: nächste Rechnung ist 0090
		expect(
			schliesseAb(
				db,
				firmaId,
				(() => {
					const e = erstelleEntwurf(db, firmaId, nutzerId);
					befuellen(e.id);
					return e.id;
				})(),
				nutzerId
			)
		).toMatchObject({ nummer: '0090' });
		// Storno-Dokument: kein Zahlungsaufruf
		const dok = dokumentEingabe(db, s);
		expect(dok.stornoZu?.nummer).toBe('0089');
	});

	it('Kopie: neuer Entwurf mit positiven Positionen', () => {
		const r = abgeschlossen();
		const s = storniere(db, firmaId, r.id, '', nutzerId);
		const k = kopiere(db, firmaId, s.id, nutzerId);
		expect(k).toMatchObject({ status: 'entwurf', nummer: null, kundeId });
		expect(positionenZu(db, k.id)[0].gesamtNettoCent).toBe(200000);
		expect(holeRechnung(db, firmaId, k.id)!.titel).toBe('Rechnung');
	});

	it('Zurücknehmen nur für die letzte Nummer ohne PDF/Zahlung', () => {
		const a = abgeschlossen();
		const b = abgeschlossen();
		expect(pruefeZuruecknehmen(db, firmaId, a)).toMatch(/weitere Nummern/);
		nimmAbschlussZurueck(db, firmaId, b.id, nutzerId);
		expect(holeRechnung(db, firmaId, b.id)).toMatchObject({
			status: 'entwurf',
			nummer: null,
			kundeSnapshot: null
		});
		// Nummer 0090 ist wieder frei
		expect(schliesseAb(db, firmaId, b.id, nutzerId)).toMatchObject({ nummer: '0090' });
		erfasseZahlung(
			db,
			firmaId,
			b.id,
			{ datum: '2026-11-02', betragCent: 100, notiz: '' },
			nutzerId
		);
		expect(() => nimmAbschlussZurueck(db, firmaId, b.id, nutzerId)).toThrow(/Zahlungen/);
		loescheZahlung(db, firmaId, b.id, zahlungenZu(db, b.id)[0].id, nutzerId);
	});

	it('während einer laufenden PDF-Ausgabe keine Rücknahme; danach wieder möglich', () => {
		const r = abgeschlossen();
		const fertig = beginneAusgabe(r.id);
		expect(pruefeZuruecknehmen(db, firmaId, holeRechnung(db, firmaId, r.id)!)).toMatch(
			/PDF dieser Rechnung erzeugt/
		);
		expect(() => nimmAbschlussZurueck(db, firmaId, r.id, nutzerId)).toThrow(AktionNichtMoeglich);
		expect(holeRechnung(db, firmaId, r.id)!.nummer).toBe(r.nummer);
		fertig();
		fertig(); // doppelt aufgerufen: zählt nur einmal
		nimmAbschlussZurueck(db, firmaId, r.id, nutzerId);
		expect(holeRechnung(db, firmaId, r.id)!.status).toBe('entwurf');
	});
});

describe('Erstattung nach Storno', () => {
	const bezahltUndStorniert = () => {
		const r = erstelleEntwurf(db, firmaId, nutzerId);
		befuellen(r.id);
		schliesseAb(db, firmaId, r.id, nutzerId);
		erfasseZahlung(
			db,
			firmaId,
			r.id,
			{ datum: '2026-11-05', betragCent: 200000, notiz: '' },
			nutzerId
		);
		storniere(db, firmaId, r.id, 'Termin abgesagt', nutzerId);
		return r.id;
	};
	const offen = (id: number) => offeneErstattungCent(db, firmaId, holeRechnung(db, firmaId, id)!);
	const einnahmen = (jahr: number) => euerBericht(db, firmaId, jahr).ergebnis.summeEinnahmen;

	it('mindert die Einnahmen im Jahr der Erstattung, das Jahr der Zahlung bleibt', () => {
		const id = bezahltUndStorniert();
		expect(offen(id)).toBe(200000);
		expect(einnahmen(2026)).toBe(200000);
		erfasseErstattung(
			db,
			firmaId,
			id,
			{ datum: '2027-01-10', betragCent: 150000, notiz: '' },
			nutzerId
		);
		expect(offen(id)).toBe(50000);
		expect(einnahmen(2026)).toBe(200000);
		expect(einnahmen(2027)).toBe(-150000);
		expect(holeRechnung(db, firmaId, id)!.status).toBe('storniert');

		// DATEV: Rückzahlung vom Geldkonto, Erlöse im Soll gemindert
		const { buchungen } = datevBuchungen(db, firmaId, 2027, leseDatevEinstellungen(db, firmaId));
		expect(buchungen).toHaveLength(1);
		expect(buchungen[0]).toMatchObject({ cent: 150000, seite: 'H', datum: '2027-01-10' });
	});

	it('nie mehr als eingegangen, doppeltes Absenden bucht einmal, nur Erstattungen sind löschbar', () => {
		const id = bezahltUndStorniert();
		const z = { datum: '2026-12-01', betragCent: 200000, notiz: '' };
		expect(() =>
			erfasseErstattung(db, firmaId, id, { ...z, betragCent: 200001 }, nutzerId)
		).toThrow(/höchstens/);
		expect(() => erfasseErstattung(db, firmaId, id, { ...z, betragCent: 0 }, nutzerId)).toThrow(
			AktionNichtMoeglich
		);
		erfasseErstattung(db, firmaId, id, z, nutzerId, 'vorgang-1');
		erfasseErstattung(db, firmaId, id, z, nutzerId, 'vorgang-1');
		expect(() =>
			erfasseErstattung(db, firmaId, id, { ...z, betragCent: 100 }, nutzerId, 'vorgang-1')
		).toThrow(/anderen Angaben/);
		const [eingang, erstattung] = zahlungenZu(db, id);
		expect([eingang.betragCent, erstattung.betragCent]).toEqual([200000, -200000]);
		expect(offen(id)).toBe(0);
		expect(() => loescheZahlung(db, firmaId, id, eingang.id, nutzerId)).toThrow(/nur Erstattungen/);
		loescheZahlung(db, firmaId, id, erstattung.id, nutzerId);
		expect(offen(id)).toBe(200000);
	});

	it('nur zu stornierten Rechnungen', () => {
		const r = erstelleEntwurf(db, firmaId, nutzerId);
		befuellen(r.id);
		schliesseAb(db, firmaId, r.id, nutzerId);
		expect(() =>
			erfasseErstattung(
				db,
				firmaId,
				r.id,
				{ datum: '2026-12-01', betragCent: 1, notiz: '' },
				nutzerId
			)
		).toThrow(/stornierten/);
	});
});

describe('Rechnungen über 0 € und mit negativem Betrag', () => {
	it('0 €: mit dem Abschluss bezahlt, Rücknahme bleibt möglich', () => {
		const r = erstelleEntwurf(db, firmaId, nutzerId);
		befuellen(r.id, '0');
		schliesseAb(db, firmaId, r.id, nutzerId);
		const fertig = holeRechnung(db, firmaId, r.id)!;
		expect(fertig.status).toBe('bezahlt');
		expect(pruefeZuruecknehmen(db, firmaId, fertig)).toBeNull();
		nimmAbschlussZurueck(db, firmaId, r.id, nutzerId);
		expect(holeRechnung(db, firmaId, r.id)!.status).toBe('entwurf');
	});

	it('negativ: offen, bis die Auszahlung erfasst ist', () => {
		const r = erstelleEntwurf(db, firmaId, nutzerId);
		befuellen(r.id, '-100');
		schliesseAb(db, firmaId, r.id, nutzerId);
		const status = () => holeRechnung(db, firmaId, r.id)!.status;
		const zahle = (betragCent: number) =>
			erfasseZahlung(db, firmaId, r.id, { datum: '2026-11-05', betragCent, notiz: '' }, nutzerId);
		expect(status()).toBe('offen');
		expect(() => zahle(100)).toThrow(/mit Minus/);
		zahle(-4000);
		expect(status()).toBe('offen');
		expect(() => zahle(-6001)).toThrow(ZahlungBestaetigen);
		zahle(-6000);
		expect(status()).toBe('bezahlt');
		loescheZahlung(db, firmaId, r.id, zahlungenZu(db, r.id)[0].id, nutzerId);
		expect(status()).toBe('offen');
	});
});
