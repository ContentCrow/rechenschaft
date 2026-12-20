/** Gemeinsamer Aufbau der Sicherungstests (nur von *.spec.ts benutzt, nicht Teil der App) */
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import Cipher from 'better-sqlite3-multiple-ciphers';
import { speichereDatei } from './dateien';
import { oeffneDatenbank, type DB } from './db/oeffnen';
import { sicherungsZiele } from './db/schema';
import { legeDemoNutzerAn } from './demodaten';
import { richteEin } from './einrichtung';
import { legeZielAn } from './sicherung';

/** Für diese Plattform geladenes restic (node desktop/restic-laden.mjs) */
export const programm = resolve(
	'desktop/restic',
	`${process.platform}-${process.arch}`,
	process.platform === 'win32' ? 'restic.exe' : 'restic'
);
export const mitRestic = existsSync(programm);
// In der CI darf die Sicherung nicht stillschweigend ungeprüft bleiben
if (process.env.CI && !mitRestic)
	throw new Error('restic fehlt: vorher „node desktop/restic-laden.mjs“ ausführen.');
const einrichtung = {
	firmenname: 'Beispiel GmbH',
	inhaberVorname: 'Erika',
	inhaberNachname: 'Muster',
	email: 'erika@example.org',
	passwort: 'x'.repeat(12),
	naechsteRechnungsnummer: 1,
	naechsteKundennummer: 10001,
	kleinunternehmerSeit: '2023-01-01'
};

export async function aufbau(schluessel?: string) {
	const basis = mkdtempSync(join(tmpdir(), 'rs-faelle-'));
	const db = schluessel
		? oeffneDatenbank(join(basis, 'rechenschaft.db'), 'drizzle', { schluessel, treiber: Cipher })
		: oeffneDatenbank(':memory:');
	await richteEin(db, einrichtung);
	const { firmaId } = await legeDemoNutzerAn(db, basis, {
		name: 'Demo Nutzer',
		email: 'demo@example.org',
		passwort: 'demo-passwort-123'
	});
	return { db, basis, firmaId };
}

export const beleg = (db: DB, basis: string, firmaId: number, text: string) =>
	speichereDatei(db, basis, {
		firmaId,
		besitzerTyp: 'ausgabe',
		besitzerId: 1,
		art: 'beleg',
		inhalt: Buffer.from(`%PDF-1.4 ${text}`),
		name: `${text}.pdf`,
		mime: 'application/pdf'
	});

/** Nur der Eintrag, ohne Archiv am Ziel */
export const ordnerZiel = (db: DB, name: string, adresse: string) =>
	db.insert(sicherungsZiele).values({ art: 'ordner', name, adresse }).returning().get();

/** Ziel wie in der App eingerichtet: Archiv anlegen, dann eintragen (braucht restic) */
export const archivZiel = (db: DB, basis: string, name: string, adresse: string) =>
	legeZielAn(db, basis, { art: 'ordner', name, adresse, zugang: null });
