import { describe, expect, it } from 'vitest';
import { belegNummerAusDateiname, parseEuerMappe } from './euerTabelle';
import { trenneEmpfaenger } from '../ausgabe';

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

// Erfundene Beispielwerte im Aufbau der bisherigen EÜR-Vorlage
const mappe = [
	{ name: 'Startseite', zeilen: [['Vorlage EÜR']] },
	{
		name: 'Einnahmen',
		zeilen: [
			['Erfassung der Einnahmen'],
			[
				'Beleg Nr.',
				'Rechnungsdatum',
				'Zahlungsdatum',
				'Rechnungs-Nr.',
				'Beleg - Geschäftsvorgang',
				'Betrag brutto',
				'UST',
				'Betrag Netto',
				'Bemerkung'
			],
			[1, '20.10.2023', '20.10.2023', 'R-0001', 'Dienstleistung', 190, 0, 190, 'bar'],
			[2, '27.10.2023', null, 'R-0002', 'Dienstleistung', 0, 0, 0, 'storniert']
		]
	},
	{
		name: 'Ausgaben',
		zeilen: [
			['Erfassung der Ausgaben'],
			[
				'Beleg Nr.',
				'Rechnungsdatum',
				'Zahlungsdatum',
				'Beleg - Geschäftsvorgang',
				'Betrag brutto',
				'UST',
				'Betrag Netto',
				'Bemerkung'
			],
			[
				1,
				d('2023-09-20'),
				d('2023-10-02'),
				'Webhosting 12 Monate (Hoster GmbH)',
				36.27,
				0.19,
				30.478991,
				'Kreditkarte'
			],
			[null, null, null, null, null, null, null, null],
			[null, null, null, null, null, null, 0, null],
			[2, d('2023-11-19'), d('2024-11-20'), 'USB-Stick (Shop)', 84.98, 0.19, 71.41, 'Bank'],
			[3, '24.09.2024', '24.09.2024', 'Jahreslizenz Software', 177.31, '19 %', 149, ''],
			[4, d('2025-07-09'), null, 'Bildpaket', 52.97, 0.081, 49, ''],
			[4, d('2025-07-10'), null, 'Doppelt', 1, 0, 1, '']
		]
	},
	{
		name: 'Finanzierung',
		zeilen: [
			['Finanzierung'],
			['Hier erfassen Sie …'],
			['Wenn Sie Tilgungen erfassen …'],
			['Datum', 'Einlage - Darlehen - Tilgung - Gesellschafterauszahlung - Entnahme', 'Betrag'],
			[d('2023-11-16'), 'Privateinlage', 450],
			[d('2024-09-17'), 'Privatentnahme', -3000],
			[d('2025-04-14'), 'Privateinlage für versehentliche Zahlung', 20.09],
			[d('2025-05-01'), 'Privatentnahme', 100]
		]
	}
];

describe('parseEuerMappe', () => {
	const r = parseEuerMappe(mappe);

	it('erkennt die Blätter an den Spaltenköpfen', () => {
		expect(r.einnahmen?.blatt).toBe('Einnahmen');
		expect(r.ausgaben?.blatt).toBe('Ausgaben');
		expect(r.finanzierung?.blatt).toBe('Finanzierung');
	});

	it('liest Ausgaben inkl. Empfänger in Klammern und Steuersatz', () => {
		const [a1, a2, a3, a4] = r.ausgaben!.zeilen;
		expect(a1).toMatchObject({
			nr: 1,
			empfaenger: 'Hoster GmbH',
			beschreibung: 'Webhosting 12 Monate',
			belegdatum: '2023-09-20',
			zahlungsdatum: '2023-10-02',
			bruttoCent: 3627,
			steuersatzHundertstel: 1900,
			nettoCent: 3048,
			bemerkung: 'Kreditkarte',
			fehler: []
		});
		expect(a2.hinweise.join(' ')).toMatch(/Tippfehler beim Jahr/);
		expect(a3.steuersatzHundertstel).toBe(1900);
		expect(a3.belegdatum).toBe('2024-09-24');
		expect(a3.hinweise.join(' ')).toMatch(/Kein Zahlungsempfänger/);
		expect(a4.steuersatzHundertstel).toBe(810);
		expect(a4.zahlungsdatum).toBeNull();
		expect(a4.fehler.join(' ')).toMatch(/mehrfach/);
	});

	it('liest Finanzierungen mit Vorzeichen', () => {
		const f = r.finanzierung!.zeilen;
		expect(f[0]).toMatchObject({ datum: '2023-11-16', art: 'einlage', betragCent: 45000 });
		expect(f[1]).toMatchObject({ art: 'entnahme', betragCent: 300000, fehler: [] });
		expect(f[2].art).toBe('einlage');
		expect(f[3].fehler.join(' ')).toMatch(/Vorzeichen/);
	});

	it('liest Zahlungsdaten der Einnahmen', () => {
		expect(r.einnahmen!.zeilen[0]).toMatchObject({
			nummer: '0001',
			zahlungsdatum: '2023-10-20',
			bruttoCent: 19000
		});
		expect(r.einnahmen!.zeilen[1].zahlungsdatum).toBeNull();
	});

	it('erkennt eine einfache Ausgabenliste mit Kopf in Zeile 1', () => {
		const einfach = parseEuerMappe([
			{
				name: 'Tabelle1',
				zeilen: [
					['Nr.', 'Belegdatum', 'Zahlungsempfänger', 'Beschreibung', 'Brutto', 'MwSt'],
					['007', '01.02.2026', 'Post', 'Briefmarken', '28,50', 0]
				]
			}
		]);
		expect(einfach.ausgaben!.zeilen[0]).toMatchObject({
			nr: 7,
			empfaenger: 'Post',
			beschreibung: 'Briefmarken',
			bruttoCent: 2850,
			nettoCent: 2850
		});
	});
});

describe('belegNummerAusDateiname', () => {
	it.each([
		['001_Netcup.pdf', 1],
		['000.pdf', 0],
		['Beleg 012 Amazon 2025-06-17.jpg', 12],
		['2025-06-17_019_Rechnung.png', 19],
		['Rechnung 12345.pdf', null],
		['001 und 002.pdf', null],
		['ohne.pdf', null]
	])('%s → %s', (name, nr) => expect(belegNummerAusDateiname(name)).toBe(nr));
});

describe('trenneEmpfaenger', () => {
	it('nimmt die letzte Klammer als Empfänger', () => {
		expect(trenneEmpfaenger('Gewerbeanmeldung (Stadt X)')).toEqual({
			empfaenger: 'Stadt X',
			beschreibung: 'Gewerbeanmeldung'
		});
		expect(trenneEmpfaenger('Lizenz')).toEqual({ empfaenger: '', beschreibung: 'Lizenz' });
	});
});
