import { describe, expect, it } from 'vitest';
import { berechneEuer, formatKurs, inFremdwaehrung, parseKursE8 } from './euer';

describe('berechneEuer', () => {
	it('rechnet Gewinn und Cash-Flow wie die Excel-Vorlage (Kleinunternehmer)', () => {
		const r = berechneEuer({
			jahr: 2025,
			einnahmen: [
				{ betragCent: 500000, ustCent: 0 },
				{ betragCent: 25000, ustCent: 0 }
			],
			ausgaben: [
				{ bruttoCent: 11900, nettoCent: 10000 },
				{ bruttoCent: 2600, nettoCent: 2600 }
			],
			anlagen: [
				// Laptop 1.190 € brutto im Oktober 2025, linear 3 Jahre: AfA 2025 = 99,17 €
				{
					anschaffungsdatum: '2025-10-01',
					bezahltAm: '2025-10-01',
					anschaffungskostenCent: 119000,
					methode: 'linear',
					nutzungsdauerJahre: 3,
					vorsteuerCent: 0
				},
				// Vorjahres-GWG: keine AfA, keine Investition 2025
				{
					anschaffungsdatum: '2024-05-01',
					bezahltAm: '2024-05-01',
					anschaffungskostenCent: 50000,
					methode: 'gwg',
					nutzungsdauerJahre: 1,
					vorsteuerCent: 0
				}
			],
			finanzierungen: [
				{ art: 'entnahme', betragCent: 200000 },
				{ art: 'einlage', betragCent: 30000 }
			]
		});
		expect(r.summeEinnahmen).toBe(525000);
		expect(r.ausgabenNetto).toBe(12600);
		expect(r.enthalteneVorsteuer).toBe(1900);
		expect(r.abschreibungen).toBe(9917);
		expect(r.summeAusgaben).toBe(12600 + 1900 + 9917);
		expect(r.gewinn).toBe(525000 - 24417);
		expect(r.investitionen).toBe(119000);
		expect(r.finanzierung).toBe(-170000);
		expect(r.einlagen).toBe(30000);
		expect(r.entnahmen).toBe(-200000);
		expect(r.cashFlow).toBe(9917 - 119000 - 170000);
		expect(r.ueberschuss).toBe(r.gewinn + r.cashFlow);
		// Überschuss = Geldfluss: Einnahmen − bezahlte Ausgaben − Investition + Finanzierung
		expect(r.ueberschuss).toBe(525000 - 14500 - 119000 - 170000);
	});

	it('Vorsteuer aus Anlagen bei Regelbesteuerung', () => {
		const r = berechneEuer({
			jahr: 2026,
			einnahmen: [{ betragCent: 119000, ustCent: 19000 }],
			ausgaben: [],
			anlagen: [
				{
					anschaffungsdatum: '2026-01-10',
					bezahltAm: '2026-01-10',
					anschaffungskostenCent: 100000,
					methode: 'linear',
					nutzungsdauerJahre: 2,
					vorsteuerCent: 19000
				}
			],
			finanzierungen: []
		});
		expect(r.einnahmenNetto).toBe(100000);
		expect(r.vereinnahmteUst).toBe(19000);
		expect(r.enthalteneVorsteuer).toBe(19000);
		expect(r.abschreibungen).toBe(50000);
		expect(r.ueberschuss).toBe(119000 - 119000);
	});
});

describe('Wechselkurs', () => {
	it('parst und rechnet um', () => {
		expect(parseKursE8('0,95238254')).toBe(95238254);
		expect(parseKursE8('1.05')).toBe(105000000);
		expect(parseKursE8('0,9')).toBe(90000000);
		expect(() => parseKursE8('abc')).toThrow();
		expect(() => parseKursE8('0')).toThrow();
		expect(inFremdwaehrung(1000000, 95238254)).toBe(952383);
		expect(inFremdwaehrung(-1000, 95238254)).toBe(-952);
		expect(formatKurs(95238254)).toBe('0,95238254');
	});
});
