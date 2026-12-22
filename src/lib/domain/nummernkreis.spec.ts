import { describe, expect, it } from 'vitest';
import { formatNummer, vergebeNummer } from './nummernkreis';

describe('formatNummer', () => {
	it('invoiz-kompatibel: 4-stellig ohne Präfix', () => {
		expect(
			formatNummer(
				{ praefix: '', trenner: '', datumsformat: 'keins', stellen: 4, suffix: '' },
				89,
				'2026-11-01'
			)
		).toBe('0089');
	});
	it('mit Präfix und Jahr', () => {
		expect(
			formatNummer(
				{ praefix: 'RE', trenner: '-', datumsformat: 'JJJJ', stellen: 4, suffix: '' },
				1,
				'2027-01-05'
			)
		).toBe('RE-2027-0001');
	});
	it('Kundennummer', () => {
		expect(
			formatNummer(
				{ praefix: '', trenner: '', datumsformat: 'keins', stellen: 5, suffix: '' },
				10032,
				'2026-11-01'
			)
		).toBe('10032');
	});
});

describe('vergebeNummer', () => {
	it('zählt fortlaufend', () => {
		const r = vergebeNummer(
			{ naechsteNr: 89, zaehlerJahr: 2026, jaehrlichZuruecksetzen: false },
			'2027-01-02'
		);
		expect(r.laufendeNr).toBe(89);
		expect(r.neuerStand.naechsteNr).toBe(90);
	});
	it('setzt bei Jahreswechsel zurück, wenn gewünscht', () => {
		const r = vergebeNummer(
			{ naechsteNr: 89, zaehlerJahr: 2026, jaehrlichZuruecksetzen: true },
			'2027-01-02'
		);
		expect(r.laufendeNr).toBe(1);
		expect(r.neuerStand).toEqual({ naechsteNr: 2, zaehlerJahr: 2027 });
	});
	it('verweigert Rückdatierung ins Vorjahr bei jährlichem Zurücksetzen', () => {
		expect(() =>
			vergebeNummer(
				{ naechsteNr: 5, zaehlerJahr: 2027, jaehrlichZuruecksetzen: true },
				'2026-12-31'
			)
		).toThrow();
	});
	it('zählt ohne Jahr in der Nummer weiter, auch wenn jährlich zurückgesetzt werden soll', () => {
		const z = { naechsteNr: 89, zaehlerJahr: 2026, jaehrlichZuruecksetzen: true };
		const r = vergebeNummer({ ...z, datumsformat: 'keins' }, '2027-01-02');
		expect(r.laufendeNr).toBe(89);
		expect(r.neuerStand.naechsteNr).toBe(90);
		// Rückdatieren ist dann unkritisch
		expect(vergebeNummer({ ...z, datumsformat: 'keins' }, '2025-12-31').laufendeNr).toBe(89);
		expect(vergebeNummer({ ...z, datumsformat: 'JJJJ' }, '2027-01-02').laufendeNr).toBe(1);
	});
});
