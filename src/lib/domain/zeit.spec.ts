import { describe, expect, it } from 'vitest';
import { formatDauer, parseDauer } from './zeit';

describe('parseDauer', () => {
	it('liest Uhrzeit-, Dezimal- und Einheiten-Schreibweisen', () => {
		expect(parseDauer('2:15')).toBe(135);
		expect(parseDauer('0:30:00')).toBe(30);
		expect(parseDauer('2,25')).toBe(135);
		expect(parseDauer('1.5')).toBe(90);
		expect(parseDauer('2h 15m')).toBe(135);
		expect(parseDauer('90 min')).toBe(90);
		expect(parseDauer('1,5 Std')).toBe(90);
		expect(parseDauer('  ')).toBeNull();
	});
	it('lehnt Unsinn ab', () => {
		expect(() => parseDauer('abc')).toThrow();
		expect(() => parseDauer('1:75')).toThrow();
	});
});

it('formatDauer', () => {
	expect(formatDauer(135)).toBe('2:15');
	expect(formatDauer(0)).toBe('0:00');
	expect(formatDauer(-45)).toBe('−0:45');
	expect(formatDauer(null)).toBe('');
});

describe('periodeAm', async () => {
	const { periodeAm } = await import('./vereinbarung');
	it('folgt dem Rhythmus ab Beginn der Vereinbarung', () => {
		expect(periodeAm('2026-10-15', null, 'monatlich', '2026-10-20')).toEqual({
			von: '2026-10-15',
			bis: '2026-10-31'
		});
		expect(periodeAm('2026-10-15', null, 'monatlich', '2026-11-02')).toEqual({
			von: '2026-11-01',
			bis: '2026-11-30'
		});
		expect(periodeAm('2026-01-01', null, 'quartalsweise', '2026-05-10')).toEqual({
			von: '2026-04-01',
			bis: '2026-06-30'
		});
		expect(periodeAm('2026-01-01', '2026-05-15', 'quartalsweise', '2026-05-10')).toEqual({
			von: '2026-04-01',
			bis: '2026-05-15'
		});
		expect(periodeAm('2026-01-01', null, 'nach_absprache', '2026-05-10')).toEqual({
			von: '2026-01-01',
			bis: null
		});
		expect(periodeAm('2026-01-01', null, 'monatlich', '2025-12-31')).toBeNull();
	});
});
