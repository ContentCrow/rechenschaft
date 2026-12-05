import { describe, expect, it } from 'vitest';
import {
	einkommensteuer,
	einkommensteuerGrundtarif,
	schaetzeSteuer,
	solidaritaetszuschlag,
	STANDARD_EINGABEN,
	TARIFE,
	tarifFuer
} from './steuerschaetzung';

describe('Tarif § 32a EStG', () => {
	it('Grundfreibetrag und Beispielwert', () => {
		expect(einkommensteuerGrundtarif(12096, TARIFE[2025])).toBe(0);
		expect(einkommensteuerGrundtarif(12097, TARIFE[2025])).toBe(0);
		// 2024, zvE 20.000 €: (181,19·0,2995 + 2.397)·0,2995 + 991,21 = 1.725,36
		expect(einkommensteuerGrundtarif(20000, TARIFE[2024])).toBe(1725);
	});

	it.each(Object.entries(TARIFE))('%s: Zonen schließen stetig aneinander an', (_, t) => {
		const s = (x: number) => einkommensteuerGrundtarif(x, t);
		expect(Math.abs(s(t.zone2Ende) - t.c)).toBeLessThanOrEqual(1);
		expect(Math.abs(s(t.zone3Ende) - (0.42 * t.zone3Ende - t.d))).toBeLessThanOrEqual(1);
		expect(Math.abs(s(277825) - s(277826))).toBeLessThanOrEqual(1);
		// monoton steigend
		let vorher = 0;
		for (let x = 0; x < 300000; x += 997) {
			expect(s(x)).toBeGreaterThanOrEqual(vorher);
			vorher = s(x);
		}
	});

	it('Splitting und Soli', () => {
		expect(einkommensteuer(40000, TARIFE[2025], true)).toBe(
			2 * einkommensteuerGrundtarif(20000, TARIFE[2025])
		);
		expect(solidaritaetszuschlag(19950, TARIFE[2025], false)).toBe(0);
		expect(solidaritaetszuschlag(25000, TARIFE[2025], false)).toBe(600.95);
		expect(solidaritaetszuschlag(60000, TARIFE[2025], false)).toBe(3300);
		expect(solidaritaetszuschlag(25000, TARIFE[2025], true)).toBe(0);
	});

	it('unbekanntes Jahr nimmt den nächsten Tarif', () => {
		expect(tarifFuer(2027)).toMatchObject({ jahr: 2026, genau: false });
	});
});

describe('schaetzeSteuer', () => {
	it('Gewinn plus Arbeitslohn: Mehrsteuer durch das Gewerbe und Nachzahlung', () => {
		const r = schaetzeSteuer(2025, 6672.35, {
			...STANDARD_EINGABEN,
			arbeitslohn: 40000,
			lohnsteuer: 5000,
			abzuege: 6000
		});
		expect(r.nichtselbstaendig).toBe(38770);
		expect(r.zvE).toBe(Math.floor(6672.35 + 38770 - 6000));
		expect(r.gewerbesteuer).toBe(0);
		expect(r.anteilGewerbe).toBeGreaterThan(6672.35 * 0.25);
		expect(r.anteilGewerbe).toBeLessThan(6672.35 * 0.35);
		expect(r.nachzahlung).toBeCloseTo(r.steuerGesamt - 5000, 2);
	});

	it('Gewerbesteuer über dem Freibetrag mit Anrechnung', () => {
		const r = schaetzeSteuer(2026, 44500, { ...STANDARD_EINGABEN, hebesatz: 400 });
		expect(r.messbetrag).toBe(700);
		expect(r.gewerbesteuer).toBe(2800);
		expect(r.anrechnungGewerbesteuer).toBe(2800);
	});

	it('nur Gewerbe unter dem Grundfreibetrag: keine Steuer', () => {
		const r = schaetzeSteuer(2025, 6672.35, STANDARD_EINGABEN);
		expect(r.steuerGesamt).toBe(0);
		expect(r.anteilGewerbe).toBe(0);
	});
});
