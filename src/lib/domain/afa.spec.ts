import { describe, expect, it } from 'vitest';
import {
	afaImJahr,
	afaPlan,
	empfohleneMethode,
	pruefeMethode,
	restwertEnde,
	sammelpostenWarnungen,
	zulaessigeMethoden
} from './afa';

describe('afaPlan', () => {
	it('linear, monatsgenau im Anschaffungsjahr', () => {
		// 1.190 € brutto (Kleinunternehmer = Anschaffungskosten), 3 Jahre, Kauf im Oktober
		const plan = afaPlan({
			anschaffungsdatum: '2025-10-15',
			anschaffungskostenCent: 119000,
			methode: 'linear',
			nutzungsdauerJahre: 3
		});
		// 3 von 36 Monaten im ersten Jahr
		expect(plan.map((p) => p.jahr)).toEqual([2025, 2026, 2027, 2028]);
		expect(plan[0].afaCent).toBe(9917);
		expect(plan[1].afaCent).toBe(39666); // kumuliert 15/36 = 49.583 − 9.917
		expect(plan.reduce((s, p) => s + p.afaCent, 0)).toBe(119000);
		expect(plan.at(-1)!.restwertCent).toBe(0);
	});

	it('linear ab Januar endet im letzten Nutzungsjahr', () => {
		const plan = afaPlan({
			anschaffungsdatum: '2024-01-02',
			anschaffungskostenCent: 300000,
			methode: 'linear',
			nutzungsdauerJahre: 3
		});
		expect(plan).toEqual([
			{ jahr: 2024, afaCent: 100000, restwertCent: 200000 },
			{ jahr: 2025, afaCent: 100000, restwertCent: 100000 },
			{ jahr: 2026, afaCent: 100000, restwertCent: 0 }
		]);
	});

	it('Sammelposten: 5 × 20 %, unabhängig vom Monat, ohne Rundungsrest', () => {
		const plan = afaPlan({
			anschaffungsdatum: '2025-12-30',
			anschaffungskostenCent: 99999,
			methode: 'sammelposten',
			nutzungsdauerJahre: 1
		});
		expect(plan).toHaveLength(5);
		expect(plan[0].jahr).toBe(2025);
		expect(plan.reduce((s, p) => s + p.afaCent, 0)).toBe(99999);
	});

	it('GWG und digital: alles im Anschaffungsjahr', () => {
		for (const methode of ['gwg', 'digital', 'sofort'] as const) {
			const a = {
				anschaffungsdatum: '2025-11-20',
				anschaffungskostenCent: 95200,
				methode,
				nutzungsdauerJahre: 1
			};
			expect(afaImJahr(a, 2025)).toBe(95200);
			expect(afaImJahr(a, 2026)).toBe(0);
			expect(restwertEnde(a, 2025)).toBe(0);
		}
	});

	it('Restbuchwert', () => {
		const a = {
			anschaffungsdatum: '2024-07-01',
			anschaffungskostenCent: 120000,
			methode: 'linear' as const,
			nutzungsdauerJahre: 2
		};
		expect(restwertEnde(a, 2023)).toBe(0);
		expect(restwertEnde(a, 2024)).toBe(90000);
		expect(restwertEnde(a, 2025)).toBe(30000);
		expect(restwertEnde(a, 2030)).toBe(0);
	});
});

describe('Methodenwahl', () => {
	it('Grenzen netto', () => {
		expect(zulaessigeMethoden(25000)).toEqual(['sofort', 'gwg', 'digital', 'linear']);
		expect(zulaessigeMethoden(25001)).toEqual(['gwg', 'sammelposten', 'digital', 'linear']);
		expect(zulaessigeMethoden(80000)).toContain('gwg');
		expect(zulaessigeMethoden(80001)).toEqual(['sammelposten', 'digital', 'linear']);
		expect(zulaessigeMethoden(100001)).toEqual(['digital', 'linear']);
		expect(empfohleneMethode(80000)).toBe('gwg');
		expect(empfohleneMethode(80001)).toBe('linear');
	});

	it('prüft Methode und Nutzungsdauer', () => {
		expect(pruefeMethode(90000, 'gwg', 1)).toMatch(/800/);
		expect(pruefeMethode(90000, 'linear', 0)).toMatch(/Nutzungsdauer/);
		expect(pruefeMethode(90000, 'linear', 3)).toBeNull();
		expect(pruefeMethode(150000, 'sammelposten', 1)).toMatch(/1.000/);
	});

	it('warnt bei uneinheitlichem Sammelposten-Wahlrecht', () => {
		const w = sammelpostenWarnungen([
			{
				bezeichnung: 'Monitor',
				anschaffungsdatum: '2025-03-01',
				betragNettoCent: 40000,
				methode: 'sammelposten'
			},
			{
				bezeichnung: 'Stuhl',
				anschaffungsdatum: '2025-05-01',
				betragNettoCent: 60000,
				methode: 'gwg'
			},
			{
				bezeichnung: 'Lampe',
				anschaffungsdatum: '2026-05-01',
				betragNettoCent: 60000,
				methode: 'gwg'
			}
		]);
		expect([...w.keys()]).toEqual([2025]);
		expect(w.get(2025)![0]).toMatch(/Stuhl/);
	});
});
