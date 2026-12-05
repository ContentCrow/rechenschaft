import {
	closeSync,
	existsSync,
	mkdirSync,
	openSync,
	readdirSync,
	readFileSync,
	readSync,
	rmSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema';

/** Bestand aus einer neueren App-Version: diese Version darf ihn nicht öffnen (und nicht verändern). */
export class NeuererBestandFehler extends Error {}

export const bekannteMigrationen = (migrationsOrdner: string = MIGRATIONEN) =>
	(
		JSON.parse(readFileSync(join(migrationsOrdner, 'meta', '_journal.json'), 'utf8')) as {
			entries: unknown[];
		}
	).entries.length;

function eingespielteMigrationen(client: Database.Database) {
	const tabelle = client
		.prepare("select 1 from sqlite_master where type='table' and name='__drizzle_migrations'")
		.get();
	if (!tabelle) return 0;
	return (client.prepare('select count(*) as n from __drizzle_migrations').get() as { n: number })
		.n;
}

/** Anzahl der Migrationen, die noch nicht eingespielt sind (0 bei neuer, leerer Datenbank). */
export function ausstehendeMigrationen(
	client: Database.Database,
	migrationsOrdner: string
): number {
	const journal = JSON.parse(
		readFileSync(join(migrationsOrdner, 'meta', '_journal.json'), 'utf8')
	) as { entries: unknown[] };
	const tabelle = client
		.prepare("select 1 from sqlite_master where type='table' and name='__drizzle_migrations'")
		.get();
	if (!tabelle) {
		const hatDaten = client
			.prepare("select 1 from sqlite_master where type='table' and name not like 'sqlite_%'")
			.get();
		return hatDaten ? journal.entries.length : 0;
	}
	const eingespielt = (
		client.prepare('select count(*) as n from __drizzle_migrations').get() as { n: number }
	).n;
	return Math.max(0, journal.entries.length - eingespielt);
}

/**
 * Vor jeder Schemaänderung eine vollständige Kopie der Datenbank anlegen (daten/update/vor-migration-*.db).
 * Die letzten 5 Kopien bleiben erhalten.
 */
function sichereVorMigration(client: Database.Database, pfad: string) {
	const ordner = join(dirname(pfad), 'update');
	mkdirSync(ordner, { recursive: true });
	const ziel = join(ordner, `vor-migration-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
	client.exec(`VACUUM INTO '${ziel.replace(/'/g, "''")}'`);
	const alte = readdirSync(ordner)
		.filter((d) => d.startsWith('vor-migration-'))
		.sort()
		.reverse()
		.slice(5);
	for (const d of alte) rmSync(join(ordner, d), { force: true });
	return ziel;
}

/** Kopf einer unverschlüsselten SQLite-Datei; verschlüsselte Dateien beginnen mit Zufallsbytes. */
const KLARTEXT_KOPF = Buffer.from('SQLite format 3\0');

export function istKlartext(pfad: string) {
	if (!existsSync(pfad)) return false;
	const kopf = Buffer.alloc(16);
	const fd = openSync(pfad, 'r');
	try {
		return readSync(fd, kopf, 0, 16, 0) === 16 && kopf.equals(KLARTEXT_KOPF);
	} finally {
		closeSync(fd);
	}
}

/** SQL-Zeichenkette: einfache Anführungszeichen verdoppeln. */
const sqlText = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * Verschlüsselung (Desktop, SQLite3 Multiple Ciphers): Schlüssel setzen und prüfen, dass die
 * Bibliothek tatsächlich verschlüsselt – mit dem normalen better-sqlite3 würde `PRAGMA key` still
 * ignoriert. Ein Bestand im Klartext wird einmalig verschlüsselt, alte Klartext-Kopien in
 * update/ werden danach entfernt. Nie stiller Klartext (Bedrohungsmodell T1).
 */
function verschluessele(client: Database.Database, pfad: string, schluessel: string) {
	const klartext = istKlartext(pfad);
	// Bei verschlüsselter Datei zuerst den Schlüssel setzen – vorher scheitert jede Abfrage
	if (!klartext) client.pragma(`key = ${sqlText(schluessel)}`);
	try {
		client.prepare('select sqlite3mc_version()').get();
	} catch (e) {
		if (!/no such function/.test(String(e))) throw e; // z. B. falscher Schlüssel
		throw new Error(
			'Datenbank-Verschlüsselung nicht verfügbar (better-sqlite3-multiple-ciphers fehlt).',
			{ cause: e }
		);
	}
	if (klartext) {
		// Klartext lässt sich nur außerhalb des WAL-Modus verschlüsseln
		client.pragma('journal_mode = DELETE');
		client.pragma(`rekey = ${sqlText(schluessel)}`);
		if (istKlartext(pfad)) throw new Error('Datenbank konnte nicht verschlüsselt werden.');
		const ordner = join(dirname(pfad), 'update');
		if (existsSync(ordner))
			for (const d of readdirSync(ordner))
				if (istKlartext(join(ordner, d))) rmSync(join(ordner, d), { force: true });
		console.log('Datenbank wurde verschlüsselt.');
	}
	// Falscher Schlüssel → „file is not a database“ schon hier, nicht erst mitten in der Arbeit
	client.prepare('select count(*) from sqlite_master').get();
}

type Optionen = {
	/** Datenbank verschlüsselt öffnen (nur mit better-sqlite3-multiple-ciphers) */
	schluessel?: string;
	/** Treiber für Tests; Standard ist das Paket „better-sqlite3“ */
	treiber?: typeof Database;
};

/**
 * Ordner mit den Migrationen: relativ zum Arbeitsverzeichnis (Entwicklung, Tests) oder absolut von der
 * Desktop-Hülle gesetzt – im Paket liegt er im app.asar, dorthin kann man nicht wechseln.
 */
export const MIGRATIONEN = process.env.RECHENSCHAFT_MIGRATIONEN ?? 'drizzle';

/** Öffnet die SQLite-Datenbank und spielt ausstehende Migrationen ein (vorher mit Sicherungskopie). */
export function oeffneDatenbank(
	pfad: string,
	migrationsOrdner = MIGRATIONEN,
	{ schluessel, treiber = Database }: Optionen = {}
) {
	if (pfad !== ':memory:') mkdirSync(dirname(pfad), { recursive: true });
	const client = new treiber(pfad);
	if (schluessel) {
		try {
			verschluessele(client, pfad, schluessel);
		} catch (e) {
			client.close();
			throw e;
		}
	}
	client.pragma('journal_mode = WAL');
	client.pragma('foreign_keys = ON');
	client.pragma('busy_timeout = 5000');
	// Neuerer Stand (z. B. nach dem Zurückgehen auf einen älteren Installer): nicht öffnen, sonst
	// arbeitet alte Fachlogik auf einem Schema, das sie nicht kennt
	const bekannt = bekannteMigrationen(migrationsOrdner);
	const eingespielt = eingespielteMigrationen(client);
	if (eingespielt > bekannt) {
		client.close();
		throw new NeuererBestandFehler(
			`Die Daten stammen von einer neueren Version von Rechenschaft (Datenbank-Stand ${eingespielt}, ` +
				`diese Version kennt ${bekannt}). Bitte die neueste Version installieren. Die Daten bleiben unverändert.`
		);
	}
	const db = drizzle(client, { schema });
	if (pfad !== ':memory:' && ausstehendeMigrationen(client, migrationsOrdner) > 0) {
		const kopie = sichereVorMigration(client, pfad);
		console.log(`Datenbank wird aktualisiert – Sicherungskopie: ${kopie}`);
	}
	migrate(db, { migrationsFolder: migrationsOrdner });
	return db;
}

export type DB = ReturnType<typeof oeffneDatenbank>;
