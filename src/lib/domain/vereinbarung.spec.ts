import { describe, expect, it } from 'vitest';
import {
	abrechnungsPerioden,
	effektivesEnde,
	gueltigAm,
	monatsende,
	validiereVereinbarung,
	zeitraumText
} from './vereinbarung';

describe('Abrechnungsperioden', () => {
	it('Monatsende', () => {
		expect(monatsende('2026-02-10')).toBe('2026-02-28');
		expect(monatsende('2024-02-10')).toBe('2024-02-29');
		expect(monatsende('2026-11-15', 2)).toBe('2027-01-31');
	});
	it('monatlich, Beginn mitten im Monat', () => {
		expect(abrechnungsPerioden('2026-01-15', null, 'monatlich', '2026-03-31')).toEqual([
			{ von: '2026-01-15', bis: '2026-01-31' },
			{ von: '2026-02-01', bis: '2026-02-28' },
			{ von: '2026-03-01', bis: '2026-03-31' }
		]);
	});
	it('alle 3 Monate ab Beginn, Ende kürzt die letzte Periode', () => {
		expect(abrechnungsPerioden('2025-11-01', '2026-03-15', 'quartalsweise', '2027-01-01')).toEqual([
			{ von: '2025-11-01', bis: '2026-01-31' },
			{ von: '2026-02-01', bis: '2026-03-15' }
		]);
	});
	it('jährlich und ohne Rhythmus', () => {
		expect(
			abrechnungsPerioden('2025-01-01', null, 'jaehrlich', '2026-12-31').map((p) => p.bis)
		).toEqual(['2025-12-31', '2026-12-31']);
		expect(abrechnungsPerioden('2025-01-01', null, 'nach_absprache', '2026-12-31')).toEqual([]);
	});
	it('Zeitraumtext', () => {
		expect(zeitraumText('2026-03-01', '2026-03-31')).toBe('03/2026');
		expect(zeitraumText('2026-01-01', '2026-03-31')).toBe('Jan–Mär 2026');
		expect(zeitraumText('2025-11-01', '2026-01-31')).toBe('Nov 2025–Jan 2026');
	});
});

describe('Gültigkeit', () => {
	const alle = [
		{ id: 1, gueltigAb: '2025-01-01', gueltigBis: null },
		{ id: 2, gueltigAb: '2026-03-01', gueltigBis: '2026-08-31' }
	];
	it('neue Vereinbarung löst die alte ab', () => {
		expect(effektivesEnde(alle[0], alle)).toBe('2026-02-28');
		expect(gueltigAm(alle, '2026-02-15')?.id).toBe(1);
		expect(gueltigAm(alle, '2026-03-01')?.id).toBe(2);
		expect(gueltigAm(alle, '2026-09-01')).toBeNull();
		expect(gueltigAm(alle, '2024-12-31')).toBeNull();
	});
	it('prüft Eingaben', () => {
		const r = validiereVereinbarung({
			gueltigAb: '01.03.2026',
			gueltigBis: '28.02.2026',
			stundensatz: '70,00',
			rhythmus: 'monatlich'
		});
		expect(r.fehler.gueltigBis).toMatch(/vor dem Beginn/);
		expect(r.werte.stundensatzCent).toBe(7000);
		expect(
			validiereVereinbarung({ gueltigAb: '2026-03-01', rhythmus: 'x' }).fehler.rhythmus
		).toBeTruthy();
	});
});
