import { describe, expect, it } from 'vitest';
import {
	afaJeMonat,
	leseZeitraum,
	monateVon,
	monatsWerte,
	summiere,
	veraenderungProzent,
	vergleichsZeitraum,
	verschiebe,
	zeitraumTitel
} from './dashboard';
import { afaImJahr, type AnlageFuerAfa } from './afa';

const summe = (x: number[]) => x.reduce((a, b) => a + b, 0);

describe('afaJeMonat', () => {
	const linear: AnlageFuerAfa = {
		anschaffungsdatum: '2025-10-15',
		anschaffungskostenCent: 119000,
		methode: 'linear',
		nutzungsdauerJahre: 3
	};
	it('linear: Jahressummen entsprechen exakt dem AfA-Plan', () => {
		for (const j of [2024, 2025, 2026, 2027, 2028, 2029])
			expect(summe(afaJeMonat(linear, j))).toBe(afaImJahr(linear, j));
		expect(afaJeMonat(linear, 2025).slice(0, 9)).toEqual(Array(9).fill(0));
		// letztes Jahr: nur Januar bis September
		expect(afaJeMonat(linear, 2028).slice(9)).toEqual([0, 0, 0]);
		expect(afaJeMonat(linear, 2028)[8]).toBeGreaterThan(0);
	});
	it('GWG im Anschaffungsmonat, Sammelposten gleichmäßig über fünf Jahre', () => {
		const gwg: AnlageFuerAfa = { ...linear, methode: 'gwg', anschaffungskostenCent: 50000 };
		expect(afaJeMonat(gwg, 2025)[9]).toBe(50000);
		expect(summe(afaJeMonat(gwg, 2026))).toBe(0);
		const sp: AnlageFuerAfa = { ...linear, methode: 'sammelposten', anschaffungskostenCent: 90001 };
		for (const j of [2025, 2026, 2027, 2028, 2029, 2030])
			expect(summe(afaJeMonat(sp, j))).toBe(afaImJahr(sp, j));
	});
});

describe('monatsWerte', () => {
	it('ordnet nach Zahlungsdatum zu und rechnet Vorsteuer der Anlage im Zahlungsmonat', () => {
		const w = monatsWerte(2026, {
			einnahmen: [
				{ datum: '2026-01-31', betragCent: 1000 },
				{ datum: '2025-12-31', betragCent: 999 }
			],
			ausgaben: [
				{ zahlungsdatum: '2026-01-02', betragBruttoCent: 300 },
				{ zahlungsdatum: null, betragBruttoCent: 5 }
			],
			anlagen: [
				{
					anschaffungsdatum: '2026-03-01',
					anschaffungskostenCent: 100,
					methode: 'sofort',
					nutzungsdauerJahre: 1,
					bezahltAm: '2026-04-01',
					vorsteuerCent: 19
				}
			]
		});
		expect(w[0]).toEqual({ monat: 1, einnahmen: 1000, ausgaben: 300, gewinn: 700 });
		expect(w[2].ausgaben).toBe(100);
		expect(w[3].ausgaben).toBe(19);
		expect(summiere(w, [1, 2, 3])).toEqual({ einnahmen: 1000, ausgaben: 400, gewinn: 600 });
	});
});

describe('Zeiträume', () => {
	it('liest URL-Werte und fällt bei Unsinn auf den aktuellen Zeitraum zurück', () => {
		expect(leseZeitraum('monat', '2026-3', '2026-11-02')).toEqual({
			art: 'monat',
			jahr: 2026,
			nr: 3
		});
		expect(leseZeitraum('quartal', null, '2026-11-02')).toEqual({
			art: 'quartal',
			jahr: 2026,
			nr: 4
		});
		expect(leseZeitraum('monat', '2026-13', '2026-11-02')).toEqual({
			art: 'monat',
			jahr: 2026,
			nr: 11
		});
		expect(leseZeitraum(null, null, '2026-11-02')).toEqual({ art: 'jahr', jahr: 2026, nr: 1 });
	});
	it('blättert über Jahresgrenzen und vergleicht mit Vorperiode oder Vorjahr', () => {
		const jan = { art: 'monat' as const, jahr: 2026, nr: 1 };
		expect(verschiebe(jan, -1)).toEqual({ art: 'monat', jahr: 2025, nr: 12 });
		expect(verschiebe({ art: 'quartal', jahr: 2025, nr: 4 }, 1)).toEqual({
			art: 'quartal',
			jahr: 2026,
			nr: 1
		});
		expect(vergleichsZeitraum(jan, 'vorjahr')).toEqual({ art: 'monat', jahr: 2025, nr: 1 });
		expect(monateVon({ art: 'quartal', jahr: 2026, nr: 3 })).toEqual([7, 8, 9]);
		expect(zeitraumTitel({ art: 'quartal', jahr: 2026, nr: 3 })).toBe('3. Quartal 2026');
		expect(zeitraumTitel(jan)).toBe('Januar 2026');
	});
	it('Veränderung nur bei Vergleichswert ≠ 0', () => {
		expect(veraenderungProzent(150, 100)).toBe(50);
		expect(veraenderungProzent(-50, -100)).toBe(50);
		expect(veraenderungProzent(5, 0)).toBeNull();
	});
});
