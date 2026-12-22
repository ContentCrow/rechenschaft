import { createHmac, randomUUID } from 'node:crypto';
import {
	copyFileSync,
	existsSync,
	linkSync,
	mkdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import type Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import type { DB } from './db/oeffnen';
import { istKlartext } from './db/oeffnen';
import * as schema from './db/schema';
import { ausAblage, dateiSchluesselAus, zurAblage } from './dateiKrypto';
import { ablagePfad, pfadInAblage } from './dateien';
import { kennzahlen, type Kennzahlen } from './kennzahlen';
import { APP_VERSION } from './version';

/**
 * Schnappschuss für die Sicherung – eine Generation aus Datenbank, Ablage und Schlüsselbezug
 * (Plan 5.1, Prüfberichte 23.11.2026). Liegt in <basis>/sicherung-stand/. Geschäftsdaten darin sind
 * verschlüsselt, das Manifest nennt nur Technisches:
 * - rechenschaft.db: konsistente Kopie über VACUUM INTO (bleibt mit demselben Schlüssel verschlüsselt)
 * - dateien/…: Hardlinks auf die (verschlüsselten, nie überschriebenen) Ablagedateien, die diese
 *   Datenbank kennt – wird danach eine Datei gelöscht, bleibt sie in dieser Generation erhalten
 * - passwort.json (falls vorhanden): öffnet den Schlüssel mit dem Wiederherstellungscode
 * - kennzahlen.bin: offene Posten, EÜR- und DATEV-Summen, verschlüsselt wie eine Ablagedatei
 * - manifest.json: Generation, Schemastand, Prüfwert des Schlüssels, Dateiliste (neutrale Namen)
 *
 * Dateiliste, Kennzahlen und Vollexport entstehen aus der Kopie, nicht aus der laufenden Datenbank:
 * Wer während der Sicherung weiterarbeitet, verändert diese Generation nicht mehr.
 *
 * Der Stand gilt erst als Sicherung, wenn integrity_check der Kopie „ok“ meldet.
 */
export const STAND_ORDNER = 'sicherung-stand';
const KENNZAHLEN_DATEI = 'kennzahlen.bin';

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
	/** Nur in Ständen älterer Versionen; heute verschlüsselt in kennzahlen.bin */
	kennzahlen?: Kennzahlen;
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

/** Öffnet die Datenbank eines Stands wie die App (nur lesend); danach `schliesse` aufrufen */
export function oeffneStand(db: DB, ordner: string, schluessel?: string) {
	const kopie = oeffneKopie(db, join(ordner, 'rechenschaft.db'), schluessel);
	return { db: drizzle(kopie, { schema }) as unknown as DB, schliesse: () => kopie.close() };
}

/** Kennzahlen eines ausgepackten Stands, auch aus älteren Versionen (dort im Manifest) */
export function leseKennzahlen(
	ordner: string,
	manifest: SchnappschussManifest,
	schluessel: string | null
): Kennzahlen {
	if (manifest.kennzahlen) return manifest.kennzahlen;
	const pfad = join(ordner, KENNZAHLEN_DATEI);
	if (!existsSync(pfad)) throw new Error('Im gesicherten Stand fehlen die Kennzahlen.');
	return JSON.parse(
		ausAblage(readFileSync(pfad), dateiSchluesselAus(schluessel)).toString('utf8')
	) as Kennzahlen;
}

export function erstelleSchnappschuss(
	db: DB,
	basis: string,
	firmaId: number,
	schluessel = (globalThis as { __rechenschaftDbSchluessel?: string }).__rechenschaftDbSchluessel,
	/** Eigener Ordner im Datenverzeichnis, z. B. für den Export zum Herunterladen */
	ordner = join(basis, STAND_ORDNER)
): { ordner: string; manifest: SchnappschussManifest; kennzahlen: Kennzahlen } {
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
	// Ab hier zählt nur die Kopie
	const stand = oeffneStand(db, ordner, schluessel);
	let schemaStand: number;
	let bekannt: { pfad: string; sha256: string }[];
	let zahlen: Kennzahlen;
	try {
		const kopie = stand.db.$client;
		const pruefung = kopie.pragma('integrity_check', { simple: true });
		if (pruefung !== 'ok')
			throw new Error(`Die Kopie der Datenbank ist beschädigt (${String(pruefung)}).`);
		schemaStand = (
			kopie.prepare('select count(*) as n from __drizzle_migrations').get() as { n: number }
		).n;
		bekannt = stand.db
			.select({ pfad: schema.dateien.pfad, sha256: schema.dateien.sha256 })
			.from(schema.dateien)
			.all();
		zahlen = kennzahlen(stand.db, firmaId);
	} finally {
		stand.schliesse();
	}

	// 2. Ablage: alle Dateien, die diese Datenbank kennt (alle Firmen), als Hardlink
	const liste: SchnappschussManifest['dateien'] = [];
	const fehlend: string[] = [];
	for (const d of bekannt) {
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
		const ziel = join(ordner, ablagePfad(d.pfad));
		mkdirSync(dirname(ziel), { recursive: true });
		try {
			linkSync(quelle, ziel);
		} catch {
			copyFileSync(quelle, ziel); // anderes Dateisystem o. Ä.
		}
		liste.push({
			pfad: ablagePfad(d.pfad),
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
		warnungen
	};
	writeFileSync(
		join(ordner, KENNZAHLEN_DATEI),
		zurAblage(Buffer.from(JSON.stringify(zahlen), 'utf8'), dateiSchluesselAus(schluessel ?? null))
	);
	writeFileSync(join(ordner, 'manifest.json'), JSON.stringify(manifest, null, 2));
	return { ordner, manifest, kennzahlen: zahlen };
}

export function entferneSchnappschuss(basis: string) {
	rmSync(join(basis, STAND_ORDNER), { recursive: true, force: true });
}
