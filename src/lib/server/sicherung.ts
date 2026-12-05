import { randomBytes } from 'node:crypto';
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { and, desc, eq, lt } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { sicherungEinstellungen, sicherungsLaeufe, sicherungsZiele } from './db/schema';
import {
	restic,
	ResticFehler,
	resticProgramm,
	type AufrufOptionen,
	type ResticZiel
} from './resticAufruf';
import { sftpVorbereitung, type ZielEingabe } from './sicherungsZiele';
import { systemMelder } from './systemMeldung';
import { entferneSchnappschuss, erstelleSchnappschuss } from './schnappschuss';
import { vollExportStrom } from './vollexport';
import { fehlertext } from './protokoll';

/**
 * Datensicherung mit restic (ADR 0003, Plan 5.1). Ein Lauf erzeugt eine Generation:
 * 1. Schnappschuss (schnappschuss.ts) – verschlüsselte Datenbank, Ablage, Manifest
 * 2. je Ziel: Archiv anlegen, falls nötig; veraltete Sperren lösen; Datenstand sichern
 * 3. je Ziel: Vollexport in offenen Formaten über stdin (nie als Klartext-Datei auf der Platte)
 * 4. alte Stände nach der Aufbewahrungsregel entfernen (höchstens wöchentlich prune)
 * Beide Teile tragen dieselbe Kennung (Tag gen:<generation>).
 */
export type Ziel = typeof sicherungsZiele.$inferSelect;
export type Lauf = typeof sicherungsLaeufe.$inferSelect;

const HOST = 'rechenschaft';
/** Aufbewahrung: täglich 30, wöchentlich 12, monatlich 24, jährlich 11 (> 10 Jahre, § 147 AO) */
export const AUFBEWAHRUNG = [
	'--keep-daily',
	'30',
	'--keep-weekly',
	'12',
	'--keep-monthly',
	'24',
	'--keep-yearly',
	'11'
];
const AUFRAEUMEN_ALLE_MS = 7 * 86_400_000;
export const EXPORT_NAME = 'Rechenschaft_Export.zip';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Zufälliges Passwort in Fünfergruppen (30 Zeichen, 150 Bit) – steht auf dem Notfallblatt */
export function neuesPasswort() {
	const b = randomBytes(30);
	const z = [...b].map((x) => ALPHABET[x % 32]).join('');
	return z.match(/.{5}/g)!.join('-');
}

export function einstellungen(db: DB) {
	const e = db.select().from(sicherungEinstellungen).where(eq(sicherungEinstellungen.id, 1)).get();
	if (e) return e;
	db.insert(sicherungEinstellungen)
		.values({ id: 1, passwort: neuesPasswort() })
		.onConflictDoNothing()
		.run();
	return db.select().from(sicherungEinstellungen).where(eq(sicherungEinstellungen.id, 1)).get()!;
}

export const zieleListe = (db: DB) => db.select().from(sicherungsZiele).all();

export const alsResticZiel = (z: Ziel): ResticZiel => ({
	art: z.art,
	adresse: z.adresse,
	zugang: z.zugang
});

/** Liegt ein Ordnerziel auf demselben Laufwerk wie die Daten? (Plan 5.2: anderer Ausfallbereich) */
export function gleichesLaufwerk(basis: string, ordner: string) {
	try {
		return statSync(basis).dev === statSync(ordner).dev;
	} catch {
		return false;
	}
}

const cacheOrdner = (basis: string) => {
	const o = join(basis, 'sicherung-cache');
	mkdirSync(o, { recursive: true });
	return o;
};

/**
 * Führt `aufgabe` mit den Aufrufoptionen eines Ziels aus (Cache; bei SFTP die Schlüsseldatei nur für
 * diese Dauer) und räumt danach auf.
 */
export async function mitZiel<T>(
	basis: string,
	ziel: ResticZiel,
	aufgabe: (o: AufrufOptionen) => Promise<T>
) {
	const sftp = sftpVorbereitung(basis, ziel);
	try {
		return await aufgabe({ cacheOrdner: cacheOrdner(basis), vorweg: sftp.vorweg });
	} finally {
		sftp.aufraeumen();
	}
}

/** Archiv am Ziel öffnen, sonst anlegen. Ein fremdes Archiv (falsches Passwort) bleibt unberührt. */
export async function bereiteZielVor(
	basis: string,
	ziel: ResticZiel,
	passwort: string,
	o: AufrufOptionen = { cacheOrdner: cacheOrdner(basis) }
) {
	try {
		await restic(ziel, passwort, ['cat', 'config'], o);
	} catch (e) {
		if (!(e instanceof ResticFehler) || e.art !== 'kein-archiv') throw e;
		if (ziel.art === 'ordner') mkdirSync(ziel.adresse, { recursive: true });
		await restic(ziel, passwort, ['init'], o);
	}
	// Nur veraltete Sperren (abgebrochene Läufe); Sperren laufender Vorgänge bleiben
	await restic(ziel, passwort, ['unlock'], o).catch(() => undefined);
}

let laufend: Promise<SicherungsErgebnis> | null = null;
export const sicherungLaeuft = () => laufend !== null;

export type SicherungsErgebnis = {
	generation: string | null;
	ziele: { zielId: number; name: string; ok: boolean; meldung: string }[];
	warnungen: string[];
};

/** Sichert in alle aktiven Ziele (oder die angegebenen). Nie zwei Läufe gleichzeitig. */
export function sichere(db: DB, basis: string, firmaId: number, nurZiele?: number[]) {
	if (laufend) return laufend;
	laufend = sichereIntern(db, basis, firmaId, nurZiele).finally(() => (laufend = null));
	return laufend;
}

async function sichereIntern(
	db: DB,
	basis: string,
	firmaId: number,
	nurZiele?: number[]
): Promise<SicherungsErgebnis> {
	const ziele = zieleListe(db).filter((z) => (nurZiele ? nurZiele.includes(z.id) : z.aktiv));
	const ergebnis: SicherungsErgebnis = { generation: null, ziele: [], warnungen: [] };
	if (!ziele.length) return ergebnis;
	if (!resticProgramm()) {
		for (const z of ziele)
			ergebnis.ziele.push({
				zielId: z.id,
				name: z.name,
				ok: false,
				meldung: 'Das Sicherungsprogramm fehlt (nur in der Desktop-App).'
			});
		return ergebnis;
	}
	const { passwort } = einstellungen(db);
	const beginn = new Date();
	let stand: ReturnType<typeof erstelleSchnappschuss>;
	try {
		stand = erstelleSchnappschuss(db, basis, firmaId);
	} catch (e) {
		const meldung = `Schnappschuss fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`;
		for (const z of ziele) {
			protokolliereLauf(db, {
				art: 'sicherung',
				zielId: z.id,
				generation: null,
				beginn,
				ok: false,
				meldung
			});
			ergebnis.ziele.push({ zielId: z.id, name: z.name, ok: false, meldung });
		}
		entferneSchnappschuss(basis);
		return ergebnis;
	}
	const { generation } = stand.manifest;
	ergebnis.generation = generation;
	ergebnis.warnungen.push(...stand.manifest.warnungen);
	const tags = ['--host', HOST, '--tag', 'rechenschaft', '--tag', `gen:${generation}`];

	try {
		for (const z of ziele) {
			const zBeginn = new Date();
			const rz = alsResticZiel(z);
			try {
				const hinweis = await mitZiel(basis, rz, async (o) => {
					await bereiteZielVor(basis, rz, passwort, o);
					await restic(rz, passwort, ['backup', '.', ...tags, '--tag', 'daten'], {
						...o,
						cwd: stand.ordner
					});
					await restic(
						rz,
						passwort,
						['backup', '--stdin', '--stdin-filename', EXPORT_NAME, ...tags, '--tag', 'export'],
						{
							...o,
							eingabe: vollExportStrom(db, basis, firmaId).teile
						}
					);
					let hinweis = '';
					if (
						!z.letztesAufraeumenAm ||
						Date.now() - z.letztesAufraeumenAm.getTime() > AUFRAEUMEN_ALLE_MS
					) {
						try {
							await restic(
								rz,
								passwort,
								[
									'forget',
									'--host',
									HOST,
									'--tag',
									'rechenschaft',
									'--group-by',
									'host,paths',
									...AUFBEWAHRUNG,
									'--prune'
								],
								o
							);
							db.update(sicherungsZiele)
								.set({ letztesAufraeumenAm: new Date() })
								.where(eq(sicherungsZiele.id, z.id))
								.run();
						} catch (e) {
							// z. B. Ziel nur zum Anhängen: Sichern klappt, Löschen alter Stände nicht – kein Fehler
							hinweis = ` Alte Stände wurden nicht entfernt (${e instanceof Error ? e.message.slice(0, 120) : ''}).`;
						}
					}
					return hinweis;
				});
				// Fehlt eine Datei schon in der Ablage, ist sie in älteren Generationen noch da. Gesichert
				// wird der Rest; der Hinweis bleibt am Ziel stehen (Ampel gelb), bis die Ablage wieder vollständig ist.
				const fehlt = stand.manifest.fehlend.length
					? `${stand.manifest.fehlend.length} Datei(en) fehlen in der Ablage und sind nur in älteren Ständen enthalten.`
					: null;
				const meldung = `Gesichert (${stand.manifest.dateien.length} Dateien).${hinweis}${fehlt ? ` ${fehlt}` : ''}`;
				db.update(sicherungsZiele)
					.set({ letzteSicherungAm: new Date(), letzterFehler: fehlt })
					.where(eq(sicherungsZiele.id, z.id))
					.run();
				protokolliereLauf(db, {
					art: 'sicherung',
					zielId: z.id,
					generation,
					beginn: zBeginn,
					ok: true,
					meldung
				});
				ergebnis.ziele.push({ zielId: z.id, name: z.name, ok: true, meldung });
			} catch (e) {
				const meldung = e instanceof Error ? e.message : fehlertext(e);
				db.update(sicherungsZiele)
					.set({ letzterFehler: meldung })
					.where(eq(sicherungsZiele.id, z.id))
					.run();
				protokolliereLauf(db, {
					art: 'sicherung',
					zielId: z.id,
					generation,
					beginn: zBeginn,
					ok: false,
					meldung
				});
				ergebnis.ziele.push({ zielId: z.id, name: z.name, ok: false, meldung });
			}
		}
	} finally {
		entferneSchnappschuss(basis);
	}
	return ergebnis;
}

export function protokolliereLauf(
	db: DB,
	l: {
		art: 'sicherung' | 'probe';
		zielId: number;
		generation: string | null;
		beginn: Date;
		ok: boolean;
		meldung: string;
	}
) {
	db.insert(sicherungsLaeufe)
		.values({ ...l, ende: new Date() })
		.run();
	const grenze = db
		.select({ id: sicherungsLaeufe.id })
		.from(sicherungsLaeufe)
		.orderBy(desc(sicherungsLaeufe.id))
		.limit(1)
		.offset(200)
		.get();
	if (grenze)
		db.delete(sicherungsLaeufe)
			.where(lt(sicherungsLaeufe.id, grenze.id + 1))
			.run();
}

export const letzteLaeufe = (db: DB, zielId?: number, anzahl = 20) =>
	db
		.select()
		.from(sicherungsLaeufe)
		.where(zielId ? eq(sicherungsLaeufe.zielId, zielId) : undefined)
		.orderBy(desc(sicherungsLaeufe.id))
		.limit(anzahl)
		.all();

/** Letzter erfolgreicher Lauf einer Art (alle Ziele) */
export const letzterErfolg = (db: DB, art: 'sicherung' | 'probe') =>
	db
		.select()
		.from(sicherungsLaeufe)
		.where(and(eq(sicherungsLaeufe.art, art), eq(sicherungsLaeufe.ok, true)))
		.orderBy(desc(sicherungsLaeufe.id))
		.limit(1)
		.get();

// ------------------------------------------------------------------ Ziele verwalten

/** Ziel prüfen (Archiv öffnen oder anlegen) und erst bei Erfolg speichern */
export async function legeZielAn(db: DB, basis: string, eingabe: ZielEingabe) {
	const { passwort } = einstellungen(db);
	const rz: ResticZiel = { art: eingabe.art, adresse: eingabe.adresse, zugang: eingabe.zugang };
	if (!resticProgramm()) throw new Error('Das Sicherungsprogramm fehlt (nur in der Desktop-App).');
	await mitZiel(basis, rz, (o) => bereiteZielVor(basis, rz, passwort, o));
	return db.insert(sicherungsZiele).values(eingabe).returning().get();
}

export function entferneZiel(db: DB, id: number) {
	db.delete(sicherungsZiele).where(eq(sicherungsZiele.id, id)).run();
}

export function schalteZiel(db: DB, id: number, aktiv: boolean) {
	db.update(sicherungsZiele)
		.set({ aktiv, geaendertAm: new Date() })
		.where(eq(sicherungsZiele.id, id))
		.run();
}

// ------------------------------------------------------------------ Zeitplan und Ampel

const TAG_MS = 86_400_000;
/** Nach einem Fehlschlag frühestens nach einer Stunde erneut versuchen */
const WIEDERHOLEN_NACH_MS = 60 * 60_000;

/** Aktive Ziele, deren letzte Sicherung älter als einen Tag ist (und nicht gerade erst scheiterte) */
export function faelligeZiele(db: DB, jetzt = Date.now()) {
	return zieleListe(db).filter((z) => {
		if (!z.aktiv) return false;
		if (z.letzteSicherungAm && jetzt - z.letzteSicherungAm.getTime() < TAG_MS) return false;
		const letzter = letzteLaeufe(db, z.id, 1)[0];
		return !letzter || letzter.ok || jetzt - letzter.beginn.getTime() > WIEDERHOLEN_NACH_MS;
	});
}

/** Vor dem Beenden sichern, wenn die letzte Sicherung eines aktiven Ziels älter als eine Stunde ist */
export function sicherungVorBeendenNoetig(db: DB, jetzt = Date.now()) {
	return zieleListe(db).some(
		(z) => z.aktiv && (!z.letzteSicherungAm || jetzt - z.letzteSicherungAm.getTime() > 60 * 60_000)
	);
}

export type Ampel = { farbe: 'gruen' | 'gelb' | 'rot'; text: string };

/**
 * Grün: alle aktiven Ziele in den letzten 36 Stunden gesichert und eine Probe in den letzten 45 Tagen.
 * Gelb: bis 72 Stunden, Probe überfällig oder ein Ziel mit Fehler. Rot: kein Ziel oder älter.
 */
export function sicherungsAmpel(db: DB, jetzt = Date.now()): Ampel {
	const aktiv = zieleListe(db).filter((z) => z.aktiv);
	if (!aktiv.length) return { farbe: 'rot', text: 'Es ist noch kein Sicherungsziel eingerichtet.' };
	const aeltesteSicherung = Math.min(...aktiv.map((z) => z.letzteSicherungAm?.getTime() ?? 0));
	if (!aeltesteSicherung) return { farbe: 'rot', text: 'Noch nicht in alle Ziele gesichert.' };
	const stunden = (jetzt - aeltesteSicherung) / 3_600_000;
	if (stunden > 72)
		return { farbe: 'rot', text: `Letzte Sicherung vor ${Math.floor(stunden / 24)} Tagen.` };
	const probe = letzterErfolg(db, 'probe');
	const probeTage = probe ? (jetzt - probe.beginn.getTime()) / TAG_MS : Infinity;
	if (aktiv.some((z) => z.letzterFehler))
		return { farbe: 'gelb', text: 'Ein Ziel meldet einen Fehler.' };
	if (stunden > 36)
		return { farbe: 'gelb', text: `Letzte Sicherung vor ${Math.floor(stunden)} Stunden.` };
	if (probeTage > 45)
		return {
			farbe: 'gelb',
			text: probe
				? 'Die Wiederherstellungsprobe ist überfällig.'
				: 'Noch keine Wiederherstellungsprobe.'
		};
	return { farbe: 'gruen', text: 'Gesichert und geprüft.' };
}

/**
 * Täglich sichern, solange die App läuft; verpasste Läufe holt der erste Durchgang nach dem Start
 * nach. Bei Fehlschlag eine Systembenachrichtigung.
 */
export function starteSicherungsZeitplan(
	db: DB,
	basis: string,
	firmaId: () => number | null,
	probe?: () => Promise<void>
) {
	const g = globalThis as { __rechenschaftSicherungsZeitplan?: boolean };
	if (g.__rechenschaftSicherungsZeitplan) return;
	g.__rechenschaftSicherungsZeitplan = true;
	const lauf = async () => {
		const f = firmaId();
		const faellig = faelligeZiele(db);
		if (f === null || sicherungLaeuft() || !resticProgramm()) return;
		if (!faellig.length) {
			await probe?.().catch(() => undefined);
			return;
		}
		const e = await sichere(
			db,
			basis,
			f,
			faellig.map((z) => z.id)
		);
		const fehler = e.ziele.filter((z) => !z.ok);
		if (fehler.length)
			systemMelder()?.({
				titel: 'Datensicherung fehlgeschlagen',
				text: `${fehler.map((z) => z.name).join(', ')}: ${fehler[0].meldung.slice(0, 120)}`,
				url: '/einstellungen/datensicherung'
			});
	};
	setTimeout(() => void lauf(), 2 * 60_000).unref?.();
	setInterval(() => void lauf(), 15 * 60_000).unref?.();
}
