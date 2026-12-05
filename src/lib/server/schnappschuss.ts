import { createHmac, randomUUID } from 'node:crypto';
import {
	copyFileSync,
	existsSync,
	linkSync,
	mkdirSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import type Database from 'better-sqlite3';
import type { DB } from './db/oeffnen';
import { istKlartext } from './db/oeffnen';
import { dateien } from './db/schema';
import { pfadInAblage } from './dateien';
import { kennzahlen, type Kennzahlen } from './kennzahlen';
import { APP_VERSION } from './version';

/**
 * Schnappschuss für die Sicherung – eine Generation aus Datenbank, Ablage und Schlüsselbezug
 * (Plan 5.1, Prüfberichte 23.11.2026). Liegt in <basis>/sicherung-stand/ und enthält nur, was schon
 * verschlüsselt ist:
 * - rechenschaft.db: konsistente Kopie über VACUUM INTO (bleibt mit demselben Schlüssel verschlüsselt)
 * - dateien/…: Hardlinks auf die (verschlüsselten, nie überschriebenen) Ablagedateien, die diese
 *   Datenbank kennt – wird danach eine Datei gelöscht, bleibt sie in dieser Generation erhalten
 * - passwort.json (falls vorhanden): öffnet den Schlüssel mit dem Wiederherstellungscode
 * - manifest.json: Generation, Schemastand, Prüfwert des Schlüssels, Dateiliste, Kennzahlen
 *
 * Der Stand gilt erst als Sicherung, wenn integrity_check der Kopie „ok“ meldet.
 */
export const STAND_ORDNER = 'sicherung-stand';

export type SchnappschussManifest = {
	format: 'rechenschaft-sicherung';
	version: 1;
	generation: string;
	erstelltAm: string;
	app: string;
	schemaStand: number;
	datenbank: { datei: 'rechenschaft.db'; verschluesselt: boolean; groesse: number };
	/** HMAC des Datenschlüssels: Passt der Schlüssel vom Notfallblatt zu dieser Generation? */
	schluesselPruefwert: string | null;
	dateien: { pfad: string; groesse: number; sha256: string }[];
	fehlend: string[];
	kennzahlen: Kennzahlen;
	warnungen: string[];
};

export const schluesselPruefwert = (schluessel: string) =>
	createHmac('sha256', Buffer.from(schluessel, 'hex'))
		.update('rechenschaft-sicherung-pruefwert-v1')
		.digest('hex')
		.slice(0, 32);

const sqlText = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Öffnet eine Datenbankdatei mit demselben Treiber (und Schlüssel) wie die App, nur lesend */
export function oeffneKopie(db: DB, pfad: string, schluessel?: string): Database.Database {
	const Treiber = db.$client.constructor as typeof Database;
	const kopie = new Treiber(pfad, { readonly: true, fileMustExist: true });
	if (schluessel) kopie.pragma(`key = ${sqlText(schluessel)}`);
	return kopie;
}

export function erstelleSchnappschuss(
	db: DB,
	basis: string,
	firmaId: number,
	schluessel = (globalThis as { __rechenschaftDbSchluessel?: string }).__rechenschaftDbSchluessel
): { ordner: string; manifest: SchnappschussManifest } {
	const ordner = join(basis, STAND_ORDNER);
	rmSync(ordner, { recursive: true, force: true });
	mkdirSync(ordner, { recursive: true });
	const warnungen: string[] = [];

	// 1. Datenbank: konsistente Kopie, verschlüsselt wie das Original
	const dbKopie = join(ordner, 'rechenschaft.db');
	db.$client.exec(`VACUUM INTO ${sqlText(dbKopie)}`);
	if (schluessel && istKlartext(dbKopie)) {
		rmSync(ordner, { recursive: true, force: true });
		throw new Error('Die Kopie der Datenbank ist nicht verschlüsselt – Sicherung abgebrochen.');
	}
	const kopie = oeffneKopie(db, dbKopie, schluessel);
	let schemaStand: number;
	try {
		const pruefung = kopie.pragma('integrity_check', { simple: true });
		if (pruefung !== 'ok')
			throw new Error(`Die Kopie der Datenbank ist beschädigt (${String(pruefung)}).`);
		schemaStand = (
			kopie.prepare('select count(*) as n from __drizzle_migrations').get() as { n: number }
		).n;
	} finally {
		kopie.close();
	}

	// 2. Ablage: alle Dateien, die diese Datenbank kennt (alle Firmen), als Hardlink
	const liste: SchnappschussManifest['dateien'] = [];
	const fehlend: string[] = [];
	for (const d of db.select({ pfad: dateien.pfad, sha256: dateien.sha256 }).from(dateien).all()) {
		let quelle: string;
		try {
			quelle = pfadInAblage(basis, d.pfad);
		} catch {
			fehlend.push(d.pfad);
			continue;
		}
		if (!existsSync(quelle)) {
			fehlend.push(d.pfad);
			continue;
		}
		const ziel = join(ordner, d.pfad);
		mkdirSync(dirname(ziel), { recursive: true });
		try {
			linkSync(quelle, ziel);
		} catch {
			copyFileSync(quelle, ziel); // anderes Dateisystem o. Ä.
		}
		liste.push({
			pfad: d.pfad.split('\\').join('/'),
			groesse: statSync(ziel).size,
			sha256: d.sha256
		});
	}
	if (fehlend.length) warnungen.push(`${fehlend.length} Datei(en) fehlen in der Ablage.`);

	// 3. Passwortdatei (Wiederherstellung mit dem Code); schluessel.bin hängt am Gerät und fehlt bewusst
	if (existsSync(join(basis, 'passwort.json')))
		copyFileSync(join(basis, 'passwort.json'), join(ordner, 'passwort.json'));

	const manifest: SchnappschussManifest = {
		format: 'rechenschaft-sicherung',
		version: 1,
		generation: randomUUID(),
		erstelltAm: new Date().toISOString(),
		app: APP_VERSION,
		schemaStand,
		datenbank: {
			datei: 'rechenschaft.db',
			verschluesselt: !istKlartext(dbKopie),
			groesse: statSync(dbKopie).size
		},
		schluesselPruefwert: schluessel ? schluesselPruefwert(schluessel) : null,
		dateien: liste,
		fehlend,
		kennzahlen: kennzahlen(db, firmaId),
		warnungen
	};
	writeFileSync(join(ordner, 'manifest.json'), JSON.stringify(manifest, null, 2));
	return { ordner, manifest };
}

export function entferneSchnappschuss(basis: string) {
	rmSync(join(basis, STAND_ORDNER), { recursive: true, force: true });
}
