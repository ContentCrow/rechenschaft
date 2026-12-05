import { describe, expect, it } from 'vitest';
import {
	baueDokument,
	fuelleZeilen,
	parsePositionen,
	pruefeAbschluss,
	type DokumentEingabe,
	type PositionEingabe
} from './rechnung';

const pos = (p: Partial<PositionEingabe>): PositionEingabe => ({
	artikelId: null,
	artikelnummer: '',
	bezeichnung: '',
	beschreibung: '',
	menge: '1',
	einheitName: 'Stk.',
	einheitCode: 'H87',
	preis: '',
	rabatt: '',
	...p
});

const firma = {
	name: 'Muster Design',
	inhaberVorname: 'Erika',
	inhaberNachname: 'Muster',
	strasse: 'Weg 1',
	plz: '44793',
	ort: 'Bochum',
	land: 'DE',
	email: 'info@example.org',
	telefon: '',
	website: '',
	steuernummer: '306/0000/0000',
	ustIdnr: '',
	bankName: 'Bank',
	iban: 'DE89 3704 0044 0532 0130 00',
	bic: ''
};
const kunde = {
	nummer: '10027',
	typ: 'firma' as const,
	firmenname: 'Beispiel Kultur gGmbH',
	namenszusatz: '',
	anrede: '',
	titel: '',
	vorname: '',
	nachname: '',
	strasse: 'Allee 25',
	plz: '44789',
	ort: 'Bochum',
	land: 'DE'
};

function eingabe(over: Partial<DokumentEingabe> = {}): DokumentEingabe {
	const { positionen } = parsePositionen(
		[pos({ bezeichnung: 'Workshop', preis: '2.000,00' })],
		true
	);
	return {
		typ: 'rechnung',
		nummer: '0089',
		titel: 'Rechnung',
		rechnungsdatum: '2026-11-01',
		leistungVon: null,
		leistungBis: null,
		faelligAm: '2026-11-15',
		zahlungsbedingungText: 'Bitte zahlen Sie bis zum {faelligkeit} (Nr. {rechnung_nr}).',
		einleitung: 'Vielen Dank.',
		schlusstext: 'Gruß {inhaber}',
		infofelder: {},
		positionen,
		firma,
		kunde,
		kleinunternehmer: true,
		vorlage: {
			kopf: { art: 'text', text: '', logoDateiId: null },
			absenderzeile: '{firma} · {strasse} · {plz} {ort}',
			fusszeile: ['{firma}\nTelefon: {telefon}\nE-Mail: {email}'],
			infofelder: []
		},
		...over
	};
}

describe('Positionen', () => {
	it('parst deutsche Eingaben und ignoriert Leerzeilen', () => {
		const r = parsePositionen(
			[
				pos({ bezeichnung: 'Std', menge: '1,5', preis: '35' }),
				pos({}),
				pos({ bezeichnung: 'X', preis: 'abc' })
			],
			true
		);
		expect(r.positionen).toHaveLength(1);
		expect(r.positionen[0]).toMatchObject({
			mengeZehntausendstel: 15000,
			einzelpreisCent: 3500,
			gesamtNettoCent: 5250,
			steuerkategorie: 'E',
			steuersatzHundertstel: 0
		});
		expect(r.fehler[2]).toMatch(/Position 3/);
	});
});

describe('Dokument', () => {
	it('baut Infoblock, Hinweise und Summen (Kleinunternehmer)', () => {
		const d = baueDokument(eingabe());
		expect(d.info).toContainEqual(['Rechnungs-Nr.', '0089']);
		expect(d.info).toContainEqual(['Kunden-Nr.', '10027']);
		expect(d.summen.bruttoCent).toBe(200000);
		expect(d.hinweise[0]).toMatch(/Leistungsdatum dem Rechnungsdatum/);
		expect(d.hinweise[1]).toBe('Bitte zahlen Sie bis zum 15.11.2026 (Nr. 0089).');
		expect(d.hinweise.at(-1)).toMatch(/§ 19/);
		expect(d.schlusstext).toBe('Gruß Erika Muster');
		expect(d.absenderzeile).toBe('Muster Design · Weg 1 · 44793 Bochum');
		expect(d.fusszeile[0]).toBe('Muster Design\nE-Mail: info@example.org'); // leere Telefonzeile entfällt
	});
	it('Leistungszeitraum ersetzt den Standardhinweis; Entwurf ohne Nummer', () => {
		const d = baueDokument(
			eingabe({ nummer: null, leistungVon: '2026-09-01', leistungBis: '2026-09-30' })
		);
		expect(d.entwurf).toBe(true);
		expect(d.info).toContainEqual(['Leistungszeitraum', '01.09.2026 –\u2060\u00a030.09.2026']);
		expect(d.hinweise.join()).not.toMatch(/Leistungsdatum dem/);
	});
	it('Storno: kein Zahlungsaufruf, Erstattungshinweis wenn bezahlt', () => {
		const d = baueDokument(
			eingabe({
				typ: 'storno',
				nummer: '0081-S',
				titel: 'Stornorechnung',
				stornoZu: { nummer: '0081', datum: '2026-09-20', bezahlt: true }
			})
		);
		expect(d.hinweise.join()).not.toMatch(/zahlen Sie/);
		expect(d.hinweise.join()).toMatch(/erstattet/);
		expect(d.untertitel).toBe('zur Rechnungs-Nr. 0081');
	});
	it('füllt Zeilen und entfernt leere', () => {
		expect(fuelleZeilen('A {x}\nB {y}\nC', { x: '1', y: '' })).toBe('A 1\nC');
	});
});

describe('Abschlussprüfung', () => {
	it('blockiert ohne Kunde/Positionen und warnt ohne Steuernummer', () => {
		const r = pruefeAbschluss(
			eingabe({ kunde: null, positionen: [], firma: { ...firma, steuernummer: '' } })
		);
		expect(r.ok).toBe(false);
		expect(r.fehler).toHaveLength(2);
		expect(r.warnungen.join()).toMatch(/Steuernummer/);
		expect(pruefeAbschluss(eingabe()).ok).toBe(true);
	});
});
