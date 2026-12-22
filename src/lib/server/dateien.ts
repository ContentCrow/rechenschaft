import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, posix, relative, resolve, sep } from 'node:path';
import { eq } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { dateien } from './db/schema';
import { ausAblage, zurAblage } from './dateiKrypto';

type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];
type Art = (typeof dateien.$inferInsert)['art'];
type BesitzerTyp = (typeof dateien.$inferInsert)['besitzerTyp'];

export const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

/** Erlaubte Dateiarten – zugleich die einzigen Ordnernamen unter dateien/ */
export const DATEI_ARTEN = dateien.art.enumValues;

/**
 * Pfade der Ablage stehen in der Datenbank immer mit „/“, damit ein Bestand auf jedem Betriebssystem
 * lesbar ist. Bis 0.1.0-alpha.3 schrieb Windows „\\“ (Migration 0024 stellt um); beim Lesen gilt beides.
 */
export const ablagePfad = (rel: string) => rel.replace(/\\/g, '/');

/**
 * Pfad einer abgelegten Datei: nur innerhalb von <basis>/dateien/, geprüft über normalisierte
 * Pfadteile (kein Präfixvergleich, „dateien2“ zählt nicht) und – wenn vorhanden – auch nach dem
 * Auflösen von Symlinks und Junctions. Wirft bei allem anderen.
 */
export function pfadInAblage(basis: string, rel: string) {
	const wurzel = resolve(basis, 'dateien');
	const voll = resolve(basis, ablagePfad(rel));
	const drin = (w: string, v: string) => {
		const r = relative(w, v);
		return r !== '' && !r.startsWith('..') && !isAbsolute(r) && !r.split(sep).includes('..');
	};
	if (!drin(wurzel, voll)) throw new Error('Ungültiger Dateipfad');
	if (existsSync(voll) && existsSync(wurzel) && !drin(realpathSync(wurzel), realpathSync(voll)))
		throw new Error('Ungültiger Dateipfad');
	return voll;
}

/**
 * Legt den Inhalt unter <basis>/dateien/<art>/<jahr>/<uuid>.<endung> ab (nie überschreibend) – in der
 * Desktop-App verschlüsselt (dateiKrypto.ts). Der Dateiname auf der Platte ist neutral; der
 * ursprüngliche Name steht nur in der (verschlüsselten) Datenbank.
 */
export function schreibeAufPlatte(
	basis: string,
	art: string,
	name: string,
	inhalt: Buffer,
	jahr = new Date().getFullYear()
) {
	if (!(DATEI_ARTEN as readonly string[]).includes(art))
		throw new Error(`Unbekannte Dateiart „${art}“`);
	if (!Number.isInteger(jahr) || jahr < 1900 || jahr > 2999) jahr = new Date().getFullYear();
	const endung = extname(name).toLowerCase();
	const rel = posix.join(
		'dateien',
		art,
		String(jahr),
		`${randomUUID()}${/^\.[a-z0-9]{1,8}$/.test(endung) ? endung : ''}`
	);
	const voll = pfadInAblage(basis, rel);
	mkdirSync(dirname(voll), { recursive: true });
	writeFileSync(voll, zurAblage(inhalt), { flag: 'wx' });
	return rel;
}

/** Schreibt eine Datei unter <basis>/dateien/<art>/<jahr>/ und legt den Datensatz an. Dateien werden nie überschrieben. */
export function speichereDatei(
	db: DB | Tx,
	basis: string,
	d: {
		firmaId: number;
		besitzerTyp: BesitzerTyp;
		besitzerId: number;
		art: Art;
		inhalt: Buffer;
		name: string;
		mime: string;
	}
) {
	const rel = schreibeAufPlatte(basis, d.art, d.name, d.inhalt);
	return db
		.insert(dateien)
		.values({
			firmaId: d.firmaId,
			besitzerTyp: d.besitzerTyp,
			besitzerId: d.besitzerId,
			art: d.art,
			pfad: rel,
			mime: d.mime,
			groesse: d.inhalt.length,
			sha256: sha256(d.inhalt),
			originalName: d.name
		})
		.returning()
		.get();
}

/** Liest eine Datei und prüft die Prüfsumme – eine veränderte Datei wird erkannt. */
export function leseDatei(db: DB, basis: string, id: number) {
	const d = db.select().from(dateien).where(eq(dateien.id, id)).get();
	if (!d) throw new Error('Datei nicht gefunden');
	const inhalt = ausAblage(readFileSync(pfadInAblage(basis, d.pfad)));
	return { datei: d, inhalt, unveraendert: sha256(inhalt) === d.sha256 };
}

/** Löscht eine abgelegte Datei; Pfade außerhalb der Ablage werden still übergangen */
export function entferneAusAblage(basis: string, rel: string) {
	let voll: string;
	try {
		voll = pfadInAblage(basis, rel);
	} catch {
		return;
	}
	rmSync(voll, { force: true });
}

export function alsDataUrl(mime: string, inhalt: Buffer) {
	return `data:${mime};base64,${inhalt.toString('base64')}`;
}
