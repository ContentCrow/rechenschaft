/**
 * Übernahme eines bestehenden Datenordners (Docker-Variante 0.3.x) in diese Instanz – Plan S3,
 * Vertrag in docs/UEBERNAHME.md.
 *
 * Ablauf:
 *  1. Die Quelle wird nie verändert: rechenschaft.db (mit -wal/-shm) wird in einen Arbeitsordner
 *     kopiert und nur die Kopie auf den aktuellen Schemastand gebracht.
 *  2. Aus der Kopie entsteht dasselbe Paket wie beim Vollexport (gleiche Tabellen, gleiche
 *     Regeln), die Dateien werden direkt aus dem Quellordner gelesen.
 *  3. Import in einer Transaktion; vor dem Festschreiben werden die Kennzahlen (Zeilen,
 *     Prüfsummen, offene Posten, EÜR, DATEV) mit der Quelle verglichen. Weicht etwas ab, bleibt
 *     diese Instanz unverändert. Das Festschreiben ist die Aktivierung.
 *  4. Der Arbeitsordner wird immer entfernt.
 */
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { istKlartext, MIGRATIONEN, oeffneDatenbank } from './db/oeffnen';
import { importiereVoll, paketAusDatenbank } from './vollexport';
import { kennzahlen, type Kennzahlen } from './kennzahlen';
import type { DB } from './db/oeffnen';

const DB_NAME = 'rechenschaft.db';
const ARBEIT = 'uebernahme-tmp';

/**
 * Entfernt Arbeitsordner abgebrochener Übernahmen (unverschlüsselte Kopie der Quelle). Beim Start
 * aufgerufen und vor jeder Übernahme – es läuft immer höchstens eine.
 */
export function raeumeUebernahmeReste(basis: string) {
	rmSync(join(basis, ARBEIT), { recursive: true, force: true });
}

export interface QuellFirma {
	id: number;
	name: string;
	kunden: number;
	rechnungen: number;
}

export interface QuellPruefung {
	fehler: string[];
	firmen: QuellFirma[];
	/** Migrationen der Quelle / dieser Version */
	schema: { quelle: number; app: number };
}

function journalLaenge(migrationsOrdner: string) {
	return (
		JSON.parse(readFileSync(join(migrationsOrdner, 'meta', '_journal.json'), 'utf8')) as {
			entries: unknown[];
		}
	).entries.length;
}

/**
 * Kopiert rechenschaft.db mit -wal/-shm in einen Arbeitsordner. Selbst nur lesendes Öffnen der
 * Quelle könnte sonst den WAL-Index (-shm) neu schreiben, etwa nach einem harten Beenden.
 */
function kopiereDatenbank(ordner: string, ziel: string) {
	mkdirSync(ziel, { recursive: true });
	for (const endung of ['', '-wal', '-shm']) {
		const d = join(ordner, DB_NAME + endung);
		if (existsSync(d)) copyFileSync(d, join(ziel, DB_NAME + endung));
	}
	return join(ziel, DB_NAME);
}

/**
 * Prüft einen Datenordner, ohne ihn zu verändern (auf einer Kopie). Die Kopie ist Klartext und liegt
 * deshalb im Datenverzeichnis, wo der nächste Start sie nach einem Absturz entfernt.
 */
export function pruefeQuellordner(
	basis: string,
	ordner: string,
	migrationsOrdner = MIGRATIONEN
): QuellPruefung {
	const app = journalLaenge(migrationsOrdner);
	const leer: QuellPruefung = { fehler: [], firmen: [], schema: { quelle: 0, app } };
	const pfad = join(ordner, DB_NAME);
	if (!existsSync(pfad))
		return { ...leer, fehler: [`Im Ordner liegt keine ${DB_NAME} – ist das der Datenordner?`] };
	if (!istKlartext(pfad))
		return {
			...leer,
			fehler: [
				'Die Datenbank ist verschlüsselt (Daten einer Desktop-App?). Bitte dort einen Vollexport erstellen und diesen übernehmen.'
			]
		};
	let c: Database.Database | undefined;
	const arbeit = join(basis, ARBEIT, randomUUID());
	try {
		c = new Database(kopiereDatenbank(ordner, arbeit), { readonly: true, fileMustExist: true });
		const quelle = (
			c.prepare('select count(*) as n from __drizzle_migrations').get() as { n: number }
		).n;
		const fehler: string[] = [];
		if (quelle > app)
			fehler.push(
				'Die Daten stammen aus einer neueren Rechenschaft-Version – bitte zuerst diese App aktualisieren.'
			);
		const firmen = (
			c
				.prepare(
					`SELECT f.id, f.name,
						(SELECT count(*) FROM kunden k WHERE k.firma_id = f.id) AS kunden,
						(SELECT count(*) FROM rechnungen r WHERE r.firma_id = f.id) AS rechnungen
					 FROM firmen f ORDER BY f.id`
				)
				.all() as QuellFirma[]
		).filter((f) => f.kunden + f.rechnungen > 0);
		if (!firmen.length) fehler.push('In den Daten gibt es keine Firma mit Kunden oder Rechnungen.');
		return { fehler, firmen, schema: { quelle, app } };
	} catch (e) {
		return { ...leer, fehler: [`Die Datenbank lässt sich nicht lesen: ${(e as Error).message}`] };
	} finally {
		c?.close();
		rmSync(arbeit, { recursive: true, force: true });
	}
}

/**
 * Übernimmt den Datenordner `ordner` in die (leere) Firma `firmaId` dieser Instanz. `quellFirmaId`
 * ist nötig, wenn es in der Quelle mehrere Firmen mit Daten gibt.
 */
export function uebernehmeOrdner(
	db: DB,
	basis: string,
	firmaId: number,
	ordner: string,
	nutzerId: number,
	{
		quellFirmaId,
		migrationsOrdner = MIGRATIONEN
	}: { quellFirmaId?: number; migrationsOrdner?: string } = {}
): { tabellen: Record<string, number>; kennzahlen: Kennzahlen } {
	const p = pruefeQuellordner(basis, ordner, migrationsOrdner);
	if (p.fehler.length) throw new Error(p.fehler.join(' '));
	const firma = quellFirmaId ?? (p.firmen.length === 1 ? p.firmen[0].id : undefined);
	if (firma === undefined || !p.firmen.some((f) => f.id === firma))
		throw new Error('In den Daten gibt es mehrere Firmen – bitte eine auswählen.');

	raeumeUebernahmeReste(basis);
	const arbeit = join(basis, ARBEIT, randomUUID());
	let quelle: DB | undefined;
	try {
		// Ohne Schlüssel: Die Kopie bleibt Klartext und lebt nur bis zum Ende dieser Funktion
		quelle = oeffneDatenbank(kopiereDatenbank(ordner, arbeit), migrationsOrdner);
		const soll = kennzahlen(quelle, firma);
		const paket = paketAusDatenbank(quelle, ordner, firma);
		const tabellen = importiereVoll(db, firmaId, basis, paket, nutzerId, soll);
		return { tabellen, kennzahlen: soll };
	} finally {
		quelle?.$client.close();
		rmSync(arbeit, { recursive: true, force: true });
	}
}
