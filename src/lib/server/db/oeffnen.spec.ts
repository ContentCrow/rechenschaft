import {
	cpSync,
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import Cipher from 'better-sqlite3-multiple-ciphers';
import { expect, it } from 'vitest';
import {
	ausstehendeMigrationen,
	istKlartext,
	NeuererBestandFehler,
	oeffneDatenbank
} from './oeffnen';

it('neue Datenbank: keine Sicherungskopie; ausstehende Migration: Kopie wird angelegt', () => {
	const ordner = mkdtempSync(join(tmpdir(), 'rs-mig-'));
	const pfad = join(ordner, 'rechenschaft.db');
	// Stand „vor dem Update“: Migrationsordner ohne die neueste Migration
	const alt = join(ordner, 'drizzle-alt');
	cpSync('drizzle', alt, { recursive: true });
	const journalPfad = join(alt, 'meta', '_journal.json');
	const journal = JSON.parse(readFileSync(journalPfad, 'utf8'));
	const letzte = journal.entries.pop();
	writeFileSync(journalPfad, JSON.stringify(journal));
	rmSync(join(alt, `${letzte.tag}.sql`));

	oeffneDatenbank(pfad, alt);
	expect(existsSync(join(ordner, 'update'))).toBe(false);

	const c = new Database(pfad);
	expect(ausstehendeMigrationen(c, 'drizzle')).toBe(1);
	c.close();

	oeffneDatenbank(pfad);
	const kopien = readdirSync(join(ordner, 'update')).filter((d) => d.startsWith('vor-migration-'));
	expect(kopien).toHaveLength(1);
	const kopie = new Database(join(ordner, 'update', kopien[0]), { readonly: true });
	expect((kopie.prepare('select count(*) as n from nutzer').get() as { n: number }).n).toBe(0);
	kopie.close();
});

it('Bestand einer neueren Version: ältere App öffnet ihn nicht und verändert nichts', () => {
	const ordner = mkdtempSync(join(tmpdir(), 'rs-neuer-'));
	const pfad = join(ordner, 'rechenschaft.db');
	oeffneDatenbank(pfad).$client.close(); // Stand „neue Version“ (alle Migrationen)
	const alt = join(ordner, 'drizzle-alt');
	cpSync('drizzle', alt, { recursive: true });
	const journalPfad = join(alt, 'meta', '_journal.json');
	const journal = JSON.parse(readFileSync(journalPfad, 'utf8'));
	journal.entries.pop();
	writeFileSync(journalPfad, JSON.stringify(journal));
	const vorher = readFileSync(pfad);

	expect(() => oeffneDatenbank(pfad, alt)).toThrow(NeuererBestandFehler);
	expect(() => oeffneDatenbank(pfad, alt)).toThrow(/neueren Version/);
	expect(readFileSync(pfad).equals(vorher)).toBe(true);
	expect(existsSync(join(ordner, 'update'))).toBe(false);
});

// ------------------------------------------------------------------ Verschlüsselung (Desktop)

const KENNUNG = 'Beispiel GmbH Verschlüsselungstest';

/** true, wenn der Text irgendwo in der Datei im Klartext steht */
const enthaelt = (pfad: string) => existsSync(pfad) && readFileSync(pfad).includes(KENNUNG);

function legeFirmaAn(db: ReturnType<typeof oeffneDatenbank>) {
	db.$client.prepare('insert into firmen (name) values (?)').run(KENNUNG);
}

it('mit Schlüssel: Datenbank, WAL und Sicherungskopie enthalten keinen Klartext', () => {
	const ordner = mkdtempSync(join(tmpdir(), 'rs-enc-'));
	const pfad = join(ordner, 'rechenschaft.db');
	const db = oeffneDatenbank(pfad, 'drizzle', { schluessel: 'a'.repeat(64), treiber: Cipher });
	legeFirmaAn(db);
	expect(istKlartext(pfad)).toBe(false);
	expect(enthaelt(pfad) || enthaelt(`${pfad}-wal`)).toBe(false);
	db.$client.exec(`VACUUM INTO '${join(ordner, 'kopie.db')}'`);
	db.$client.close();
	expect(enthaelt(join(ordner, 'kopie.db'))).toBe(false);

	// Ohne oder mit falschem Schlüssel nicht lesbar
	expect(() => oeffneDatenbank(pfad, 'drizzle', { treiber: Cipher })).toThrow();
	expect(() =>
		oeffneDatenbank(pfad, 'drizzle', { schluessel: 'b'.repeat(64), treiber: Cipher })
	).toThrow(/not a database/);
	const wieder = oeffneDatenbank(pfad, 'drizzle', { schluessel: 'a'.repeat(64), treiber: Cipher });
	expect(wieder.$client.prepare('select name from firmen').get()).toEqual({ name: KENNUNG });
	wieder.$client.close();
});

it('Klartext-Bestand wird beim Öffnen mit Schlüssel verschlüsselt, Klartext-Kopien entfernt', () => {
	const ordner = mkdtempSync(join(tmpdir(), 'rs-enc-'));
	const pfad = join(ordner, 'rechenschaft.db');
	const alt = oeffneDatenbank(pfad, 'drizzle', { treiber: Cipher });
	legeFirmaAn(alt);
	alt.$client.close();
	expect(istKlartext(pfad)).toBe(true);
	cpSync(pfad, join(ordner, 'update', 'vor-migration-alt.db'));

	const db = oeffneDatenbank(pfad, 'drizzle', { schluessel: 'c'.repeat(64), treiber: Cipher });
	expect(db.$client.prepare('select name from firmen').get()).toEqual({ name: KENNUNG });
	expect(db.$client.pragma('journal_mode', { simple: true })).toBe('wal');
	db.$client.close();
	expect(istKlartext(pfad)).toBe(false);
	expect(enthaelt(pfad)).toBe(false);
	expect(existsSync(join(ordner, 'update', 'vor-migration-alt.db'))).toBe(false);
});

it('mit Schlüssel, aber ohne Verschlüsselungsbibliothek: Abbruch statt Klartext', () => {
	const pfad = join(mkdtempSync(join(tmpdir(), 'rs-enc-')), 'rechenschaft.db');
	expect(() => oeffneDatenbank(pfad, 'drizzle', { schluessel: 'a'.repeat(64) })).toThrow(
		/Verschlüsselung nicht verfügbar/
	);
});
