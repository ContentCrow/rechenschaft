import { existsSync, mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { raeumeAuf } from './aufraeumen';
import { speichereBelege, belegeZu } from './belege';
import { dateien } from './db/schema';

const TAG = 86_400_000;
const PDF = (t: string) => Buffer.from(`%PDF-1.4\n${t}\n%%EOF`);

it('verschiebt nur alte verwaiste Dateien in den Papierkorb und leert ihn nach 30 Tagen', async () => {
	const db = oeffneDatenbank(':memory:');
	await richteEin(db, {
		firmenname: 'X',
		inhaberVorname: '',
		inhaberNachname: '',
		email: 'x@example.org',
		passwort: 'x'.repeat(12),
		naechsteRechnungsnummer: 1,
		naechsteKundennummer: 10000,
		kleinunternehmerSeit: '2023-01-01'
	});
	const basis = mkdtempSync(join(tmpdir(), 'rs-auf-'));
	speichereBelege(db, basis, 1, 'ausgabe', 1, [{ name: 'echt.pdf', inhalt: PDF('a') }]);
	const echt = join(basis, db.select().from(dateien).get()!.pfad);
	const ordner = join(basis, 'dateien', 'beleg', '2026');
	mkdirSync(ordner, { recursive: true });
	const alt = join(ordner, 'verwaist-alt.pdf');
	const frisch = join(ordner, 'verwaist-frisch.pdf');
	writeFileSync(alt, 'x');
	writeFileSync(frisch, 'x');
	const vorZweiTagen = new Date(Date.now() - 2 * TAG);
	utimesSync(alt, vorZweiTagen, vorZweiTagen);
	// alter Papierkorb-Ordner
	const korbAlt = join(basis, 'papierkorb', '2026-01-01');
	mkdirSync(korbAlt, { recursive: true });
	const vor40 = new Date(Date.now() - 40 * TAG);
	utimesSync(korbAlt, vor40, vor40);

	const r = raeumeAuf(db, basis);
	expect(r).toEqual({ verschoben: 1, geloescht: 1 });
	expect(existsSync(alt)).toBe(false);
	expect(existsSync(frisch)).toBe(true);
	expect(existsSync(korbAlt)).toBe(false);
	expect(existsSync(echt)).toBe(true);
	expect(belegeZu(db, 1, 'ausgabe', 1)).toHaveLength(1);
});

it('speichert inhaltsgleiche Belege nur einmal, gleiche Namen mit anderem Inhalt zusätzlich', async () => {
	const db = oeffneDatenbank(':memory:');
	await richteEin(db, {
		firmenname: 'X',
		inhaberVorname: '',
		inhaberNachname: '',
		email: 'x@example.org',
		passwort: 'x'.repeat(12),
		naechsteRechnungsnummer: 1,
		naechsteKundennummer: 10000,
		kleinunternehmerSeit: '2023-01-01'
	});
	const basis = mkdtempSync(join(tmpdir(), 'rs-dup-'));
	const r1 = speichereBelege(db, basis, 1, 'ausgabe', 7, [
		{ name: 'Rechnung.pdf', inhalt: PDF('a') },
		{ name: 'Kopie.pdf', inhalt: PDF('a') }
	]);
	expect(r1).toEqual({ gespeichert: ['Rechnung.pdf'], doppelt: ['Kopie.pdf'] });
	const r2 = speichereBelege(db, basis, 1, 'ausgabe', 7, [
		{ name: 'Rechnung.pdf', inhalt: PDF('a') },
		{ name: 'Rechnung.pdf', inhalt: PDF('b') }
	]);
	expect(r2).toEqual({ gespeichert: ['Rechnung.pdf'], doppelt: ['Rechnung.pdf'] });
	expect(belegeZu(db, 1, 'ausgabe', 7)).toHaveLength(2);
});
