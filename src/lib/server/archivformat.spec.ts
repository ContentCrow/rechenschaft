import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { ANFANG, ENDE, feldliste } from './archivformat';

const DOKUMENT = 'docs/ARCHIVFORMAT.md';

/**
 * docs/ARCHIVFORMAT.md enthält die aus dem Schema erzeugte Feld- und Referenzliste. Nach einer
 * Schemaänderung: ARCHIVFORMAT_SCHREIBEN=1 npx vitest --run archivformat
 */
it('Archivformat beschreibt alle exportierten Tabellen und Spalten', () => {
	const soll = feldliste(oeffneDatenbank(':memory:'));
	const text = readFileSync(DOKUMENT, 'utf8').replace(/\r\n/g, '\n');
	const a = text.indexOf(ANFANG);
	const e = text.indexOf(ENDE);
	expect(a).toBeGreaterThan(0);
	expect(e).toBeGreaterThan(a);
	const ist = text.slice(a, e + ENDE.length);
	if (process.env.ARCHIVFORMAT_SCHREIBEN && ist !== soll)
		writeFileSync(DOKUMENT, text.slice(0, a) + soll + text.slice(e + ENDE.length));
	else expect(ist, 'Feldliste veraltet – siehe Kommentar im Test').toBe(soll);
});
