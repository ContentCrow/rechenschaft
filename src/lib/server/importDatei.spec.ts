import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { setzeDatenschluesselFuerTests } from './dateiKrypto';
import { leseImportDatei, schreibeImportTeil } from './importDatei';
import { erzeugeZip, zipTeile } from './zip';
import { leseZip } from './zipLesen';

afterEach(() => setzeDatenschluesselFuerTests(null));

describe('Importdateien', () => {
	it('mit Schlüssel: Teile verschlüsselt auf der Platte, gelesen wieder vollständig', () => {
		setzeDatenschluesselFuerTests('d'.repeat(64));
		const pfad = join(mkdtempSync(join(tmpdir(), 'rs-imp-')), 'export.zip');
		const teil1 = Buffer.from('Rechnung an Erika Muster, Teil eins. ');
		const teil2 = Buffer.from('Und Teil zwei mit IBAN.');
		schreibeImportTeil(pfad, teil1, true);
		schreibeImportTeil(pfad, teil2, false);
		const roh = readFileSync(pfad);
		expect(roh.includes('Erika Muster')).toBe(false);
		expect(roh.includes('IBAN')).toBe(false);
		expect(leseImportDatei(pfad).toString()).toBe(teil1.toString() + teil2.toString());
	});

	it('ältere Klartextdateien werden unverändert gelesen; abgeschnittene erkannt', () => {
		const ordner = mkdtempSync(join(tmpdir(), 'rs-imp-'));
		writeFileSync(join(ordner, 'alt.pdf'), '%PDF-1.7 Inhalt');
		expect(leseImportDatei(join(ordner, 'alt.pdf')).toString()).toBe('%PDF-1.7 Inhalt');
		schreibeImportTeil(join(ordner, 'neu.zip'), Buffer.from('abc'), true);
		writeFileSync(
			join(ordner, 'kaputt.zip'),
			readFileSync(join(ordner, 'neu.zip')).subarray(0, 12)
		);
		expect(() => leseImportDatei(join(ordner, 'kaputt.zip'))).toThrow(/unvollständig/);
	});
});

describe('ZIP als Strom', () => {
	it('Teile ergeben dasselbe Archiv wie erzeugeZip und lassen sich lesen', () => {
		const eintraege = () => [
			{ name: 'a.txt', inhalt: Buffer.from('eins'), datum: new Date(2026, 0, 1) },
			{ name: 'ordner/ä.csv', inhalt: Buffer.from('zwei;drei'), datum: new Date(2026, 0, 1) }
		];
		const strom = Buffer.concat([...zipTeile(eintraege())]);
		expect(strom.equals(erzeugeZip(eintraege()))).toBe(true);
		expect(leseZip(strom).map((e) => e.name)).toEqual(['a.txt', 'ordner/ä.csv']);
	});
});
