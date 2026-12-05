import { expect, it } from 'vitest';
import { addiereTage, formatDatum, istIsoDatum, parseDatum } from './datum';

it('addiert Tage über Monats- und Jahresgrenzen', () => {
	expect(addiereTage('2026-10-31', 14)).toBe('2026-11-14');
	expect(addiereTage('2026-12-25', 14)).toBe('2027-01-08');
	expect(addiereTage('2028-02-28', 1)).toBe('2028-02-29');
});

it('wandelt Formate um', () => {
	expect(formatDatum('2026-11-01')).toBe('01.11.2026');
	expect(parseDatum('1.11.2026')).toBe('2026-11-01');
	expect(parseDatum('2026-11-01')).toBe('2026-11-01');
	expect(() => parseDatum('31.02.2026')).toThrow();
	expect(istIsoDatum('2026-02-30')).toBe(false);
});
