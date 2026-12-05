import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import type { DB } from './db/oeffnen';
import { bekannteMigrationen } from './db/oeffnen';
import * as schema from './db/schema';
import { ausAblage, dateiSchluesselAus } from './dateiKrypto';
import { desktopNutzer } from './betrieb';
import { kennzahlen, vergleicheKennzahlen } from './kennzahlen';
import { restic, type ResticZiel } from './resticAufruf';
import { oeffneKopie, schluesselPruefwert, type SchnappschussManifest } from './schnappschuss';
import {
	bereiteZielVor,
	EXPORT_NAME,
	einstellungen,
	letzterErfolg,
	mitZiel,
	protokolliereLauf,
	zieleListe,
	alsResticZiel
} from './sicherung';
import { sicherungsZiele } from './db/schema';

/**
 * Prüfen und Wiederherstellen gesicherter Stände (Plan 5.1/5.2):
 * - pruefeStand: ein ausgepackter Datenstand passt zum Schlüssel, die Datenbank ist heil und nicht
 *   neuer als diese App, jede Ablagedatei ist vorhanden und entschlüsselt sich zur Prüfsumme,
 *   die Kennzahlen stimmen mit dem Manifest überein
 * - pruefeZiel: monatliche Probe je Ziel (restic check mit Stichprobe + Auspacken + pruefeStand)
 * - bereiteWiederherstellungVor: auf einem frischen Rechner einen Stand auspacken und prüfen; die
 *   Hülle tauscht ihn nach dem Neustart ein (desktop/main.mjs), bevor die Datenbank geöffnet wird
 */
export const WIEDERHERSTELLUNG_ORDNER = 'wiederherstellung-stand';
export const WIEDERHERSTELLUNG_MARKE = 'wiederherstellung.json';

export type StandPruefung = { manifest: SchnappschussManifest; fehler: string[]; dateien: number };

const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

export function pruefeStand(db: DB, ordner: string, schluessel: string | null): StandPruefung {
	const fehler: string[] = [];
	const manifestPfad = join(ordner, 'manifest.json');
	if (!existsSync(manifestPfad)) throw new Error('Im gesicherten Stand fehlt das Manifest.');
	const manifest = JSON.parse(readFileSync(manifestPfad, 'utf8')) as SchnappschussManifest;
	if (manifest.format !== 'rechenschaft-sicherung' || manifest.version !== 1)
		throw new Error('Unbekanntes Sicherungsformat.');
	if (
		manifest.schluesselPruefwert &&
		(!schluessel || schluesselPruefwert(schluessel) !== manifest.schluesselPruefwert)
	)
		throw new Error('Der Wiederherstellungsschlüssel passt nicht zu dieser Sicherung.');
	if (manifest.schemaStand > bekannteMigrationen())
		throw new Error(
			'Diese Sicherung stammt von einer neueren Version von Rechenschaft. Bitte zuerst die neueste Version installieren.'
		);

	const kopie = oeffneKopie(
		db,
		join(ordner, 'rechenschaft.db'),
		manifest.datenbank.verschluesselt ? (schluessel ?? undefined) : undefined
	);
	try {
		const ok = kopie.pragma('integrity_check', { simple: true });
		if (ok !== 'ok') fehler.push(`Datenbank beschädigt (${String(ok)}).`);
		const alt = drizzle(kopie, { schema }) as unknown as DB;
		const firma = desktopNutzer(alt)?.firmaId;
		if (firma !== undefined) {
			const abweichungen = vergleicheKennzahlen(manifest.kennzahlen, kennzahlen(alt, firma));
			if (abweichungen.length) fehler.push(`Kennzahlen weichen ab: ${abweichungen.join(' ')}`);
		}
	} finally {
		kopie.close();
	}

	const k = manifest.datenbank.verschluesselt ? dateiSchluesselAus(schluessel) : null;
	let dateien = 0;
	for (const d of manifest.dateien) {
		const pfad = join(ordner, d.pfad);
		if (!existsSync(pfad) || statSync(pfad).size !== d.groesse) {
			fehler.push(`Datei fehlt oder ist unvollständig: ${d.pfad}`);
			continue;
		}
		try {
			if (sha256(ausAblage(readFileSync(pfad), k)) !== d.sha256)
				fehler.push(`Prüfsumme weicht ab: ${d.pfad}`);
			else dateien++;
		} catch {
			fehler.push(`Datei lässt sich nicht entschlüsseln: ${d.pfad}`);
		}
	}
	return { manifest, fehler: fehler.slice(0, 20), dateien };
}

type Generation = { id: string; zeit: string; generation: string | null; dateien?: number };

/** Gesicherte Datenstände eines Ziels, neueste zuerst */
export async function listeGenerationen(
	basis: string,
	ziel: ResticZiel,
	passwort: string
): Promise<Generation[]> {
	return mitZiel(basis, ziel, async (o) => {
		const roh = (await restic(ziel, passwort, ['snapshots', '--json', '--tag', 'daten'], o)).stdout;
		const liste = JSON.parse(roh || '[]') as { short_id: string; time: string; tags?: string[] }[];
		return liste
			.map((s) => ({
				id: s.short_id,
				zeit: s.time,
				generation: s.tags?.find((t) => t.startsWith('gen:'))?.slice(4) ?? null
			}))
			.sort((a, b) => b.zeit.localeCompare(a.zeit));
	});
}

async function packeAus(
	basis: string,
	ziel: ResticZiel,
	passwort: string,
	schnappschuss: string,
	nach: string
) {
	rmSync(nach, { recursive: true, force: true });
	mkdirSync(nach, { recursive: true });
	await mitZiel(basis, ziel, (o) =>
		restic(ziel, passwort, ['restore', schnappschuss, '--tag', 'daten', '--target', nach], o)
	);
}

// ------------------------------------------------------------------ Probe

const PROBE_ORDNER = 'sicherung-probe';

/** Wiederherstellungsprobe eines Ziels; trägt das Ergebnis in den Verlauf ein */
export async function pruefeZiel(db: DB, basis: string, zielId: number) {
	const z = zieleListe(db).find((x) => x.id === zielId);
	if (!z) throw new Error('Ziel nicht gefunden');
	const { passwort } = einstellungen(db);
	const rz = alsResticZiel(z);
	const beginn = new Date();
	const ordner = join(basis, PROBE_ORDNER);
	const schluessel =
		(globalThis as { __rechenschaftDbSchluessel?: string }).__rechenschaftDbSchluessel ?? null;
	let ok = false;
	let meldung: string;
	try {
		await mitZiel(basis, rz, async (o) => {
			await bereiteZielVor(basis, rz, passwort, o);
			// Struktur des Archivs und eine Stichprobe der Daten lesen
			await restic(rz, passwort, ['check', '--read-data-subset=5%'], o);
		});
		const neueste = (await listeGenerationen(basis, rz, passwort))[0];
		if (!neueste) throw new Error('Im Ziel liegt noch keine Sicherung.');
		await packeAus(basis, rz, passwort, neueste.id, ordner);
		const p = pruefeStand(db, ordner, schluessel);
		// Export derselben Generation (Tags mit Komma: beide müssen passen), nicht irgendeines älteren Laufs
		const exportDa =
			neueste.generation !== null &&
			(await mitZiel(basis, rz, async (o) => {
				const tag = `export,gen:${neueste.generation}`;
				const liste = JSON.parse(
					(await restic(rz, passwort, ['snapshots', '--json', '--tag', tag], o)).stdout || '[]'
				) as unknown[];
				if (!liste.length) return false;
				return (await restic(rz, passwort, ['ls', '--tag', tag, 'latest'], o)).stdout.includes(
					`/${EXPORT_NAME}`
				);
			}));
		if (!exportDa) p.fehler.push('Der Export in offenen Formaten fehlt.');
		const fehltenSchon = p.manifest.fehlend.length
			? ` ${p.manifest.fehlend.length} Datei(en) fehlten schon beim Sichern.`
			: '';
		ok = p.fehler.length === 0;
		const stand = new Date(neueste.zeit).toLocaleString('de-DE', {
			dateStyle: 'short',
			timeStyle: 'short'
		});
		meldung = ok
			? `Stand vom ${stand} geprüft: Datenbank, ${p.dateien} Dateien und Export in Ordnung.${fehltenSchon}`
			: `Stand vom ${stand}: ${p.fehler.join(' ')}`;
	} catch (e) {
		meldung = e instanceof Error ? e.message : String(e);
	} finally {
		rmSync(ordner, { recursive: true, force: true });
	}
	if (ok)
		db.update(sicherungsZiele)
			.set({ letzteProbeAm: new Date() })
			.where(eq(sicherungsZiele.id, z.id))
			.run();
	protokolliereLauf(db, { art: 'probe', zielId: z.id, generation: null, beginn, ok, meldung });
	return { ok, meldung };
}

/** Ziel, dessen letzte erfolgreiche Probe am längsten zurückliegt (über 30 Tage), sonst null */
export function faelligeProbe(db: DB, jetzt = Date.now()) {
	const kandidaten = zieleListe(db)
		.filter((z) => z.aktiv && z.letzteSicherungAm)
		.filter((z) => !z.letzteProbeAm || jetzt - z.letzteProbeAm.getTime() > 30 * 86_400_000)
		.sort((a, b) => (a.letzteProbeAm?.getTime() ?? 0) - (b.letzteProbeAm?.getTime() ?? 0));
	return kandidaten[0] ?? null;
}

export const letzteProbe = (db: DB) => letzterErfolg(db, 'probe');

// ------------------------------------------------------------------ Wiederherstellung (frischer Rechner)

/** Schlüssel vom Notfallblatt: Leerzeichen und Bindestriche egal, 64 Hex-Zeichen */
export function leseSchluessel(eingabe: string) {
	const hex = eingabe.replace(/[\s-]/g, '').toLowerCase();
	return /^[0-9a-f]{64}$/.test(hex) ? hex : null;
}

/**
 * Packt einen Stand aus, prüft ihn mit dem Schlüssel vom Notfallblatt und legt die Marke für die
 * Hülle an. Der aktuelle (leere) Bestand bleibt bis zum Neustart unberührt.
 */
export async function bereiteWiederherstellungVor(
	db: DB,
	basis: string,
	ziel: ResticZiel,
	passwort: string,
	schluessel: string,
	schnappschuss: string
) {
	const ordner = join(basis, WIEDERHERSTELLUNG_ORDNER);
	await packeAus(basis, ziel, passwort, schnappschuss, ordner);
	let p: StandPruefung;
	try {
		p = pruefeStand(db, ordner, schluessel);
	} catch (e) {
		rmSync(ordner, { recursive: true, force: true });
		throw e;
	}
	if (p.fehler.length) {
		rmSync(ordner, { recursive: true, force: true });
		throw new Error(`Die Sicherung ist nicht vollständig in Ordnung: ${p.fehler.join(' ')}`);
	}
	// Ohne Passwortdatei aus der Sicherung: Der Schlüssel kommt in den Schlüsselbund dieses Rechners
	rmSync(join(ordner, 'passwort.json'), { force: true });
	writeFileSync(
		join(basis, WIEDERHERSTELLUNG_MARKE),
		JSON.stringify({
			generation: p.manifest.generation,
			erstelltAm: p.manifest.erstelltAm,
			dateien: p.dateien
		})
	);
	return p;
}

export function wiederhergestelltHinweis(basis: string) {
	const datei = join(basis, 'wiederhergestellt.json');
	if (!existsSync(datei)) return null;
	try {
		return JSON.parse(readFileSync(datei, 'utf8')) as {
			erstelltAm: string;
			dateien: number;
			am: string;
		};
	} catch {
		return null;
	}
}
