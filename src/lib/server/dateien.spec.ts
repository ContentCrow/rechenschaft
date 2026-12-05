import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { entferneAusAblage, pfadInAblage, schreibeAufPlatte } from './dateien';

const posix = (p: string) => p.split(sep).join('/');

const basis = () => {
	const b = mkdtempSync(join(tmpdir(), 'rs-ablage-'));
	mkdirSync(join(b, 'dateien'), { recursive: true });
	return b;
};

describe('Ablage', () => {
	it('schreibt nur bekannte Dateiarten, unter neutralem Namen', () => {
		const b = basis();
		const rel = schreibeAufPlatte(
			b,
			'beleg',
			'Rechnung Erika Muster 2026.PDF',
			Buffer.from('x'),
			2026
		);
		expect(posix(rel)).toMatch(/^dateien\/beleg\/2026\/[0-9a-f-]{36}\.pdf$/);
		expect(rel).not.toMatch(/Muster/);
		for (const art of ['../../ausserhalb', 'beleg/../../x', '', 'unbekannt'])
			expect(() => schreibeAufPlatte(b, art, 'a.pdf', Buffer.from('x'))).toThrow(/Dateiart/);
		expect(readdirSync(b)).toEqual(['dateien']);
	});

	it('ungewöhnliche Endungen und Jahre werden entschärft', () => {
		const b = basis();
		const rel = posix(schreibeAufPlatte(b, 'beleg', 'x.p/../df', Buffer.from('x'), -5));
		expect(rel).toMatch(new RegExp(`^dateien/beleg/${new Date().getFullYear()}/[0-9a-f-]{36}$`));
	});

	it('Pfade nur innerhalb von dateien/ – kein Präfix-Trick, kein Ausbruch', () => {
		const b = basis();
		expect(pfadInAblage(b, 'dateien/beleg/2026/a.pdf')).toBe(
			join(b, 'dateien', 'beleg', '2026', 'a.pdf')
		);
		for (const p of [
			'dateien2/a.pdf',
			'../a.pdf',
			'dateien/../rechenschaft.db',
			'dateien',
			'/etc/passwd'
		])
			expect(() => pfadInAblage(b, p)).toThrow(/Ungültiger Dateipfad/);
		// Löschen außerhalb wird still übergangen
		writeFileSync(join(b, 'rechenschaft.db'), 'db');
		entferneAusAblage(b, 'dateien/../rechenschaft.db');
		expect(existsSync(join(b, 'rechenschaft.db'))).toBe(true);
	});

	it('Symlink aus der Ablage heraus wird abgelehnt', () => {
		const b = basis();
		const draussen = mkdtempSync(join(tmpdir(), 'rs-draussen-'));
		writeFileSync(join(draussen, 'geheim.txt'), 'x');
		try {
			symlinkSync(draussen, join(b, 'dateien', 'link'), 'junction');
		} catch {
			return; // ohne Rechte für Verknüpfungen nicht prüfbar
		}
		expect(() => pfadInAblage(b, 'dateien/link/geheim.txt')).toThrow(/Ungültiger Dateipfad/);
	});
});
