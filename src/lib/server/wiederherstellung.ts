import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import type { DB } from './db/oeffnen';
import { bekannteMigrationen } from './db/oeffnen';
import { ausAblage, dateiSchluesselAus } from './dateiKrypto';
import { desktopNutzer } from './betrieb';
import { pruefeExport } from './exportPruefung';
import { kennzahlen, vergleicheKennzahlen, type Kennzahlen } from './kennzahlen';
import {
	restic,
	ResticFehler,
	type AufrufOptionen,
	type FehlerArt,
	type ResticZiel
} from './resticAufruf';
import {
	leseKennzahlen,
	oeffneStand,
	schluesselPruefwert,
	STAND_ORDNER,
	type SchnappschussManifest
} from './schnappschuss';
import {
	bereiteZielVor,
	EXPORT_NAME,
	einstellungen,
	mitZiel,
	nacheinander,
	protokolliereLauf,
	zieleListe,
	alsResticZiel
} from './sicherung';
import { sicherungsZiele } from './db/schema';
import { systemMelder } from './systemMeldung';

/**
 * Prüfen und Wiederherstellen gesicherter Stände (Plan 5.1/5.2):
 * - pruefeStand: ein ausgepackter Datenstand passt zum Schlüssel, die Datenbank ist heil und nicht
 *   neuer als diese App, jede Ablagedatei ist vorhanden und entschlüsselt sich zur Prüfsumme,
 *   die Kennzahlen stimmen mit dem Manifest überein
 * - pruefeZiel: monatliche Probe je Ziel (restic check mit Stichprobe + Auspacken + pruefeStand, dazu
 *   den Export derselben Generation vollständig lesen und vergleichen)
 * - bereiteWiederherstellungVor: auf einem frischen Rechner einen Stand auspacken und prüfen; die
 *   Hülle legt den Schlüssel ab und tauscht den Stand nach dem Neustart ein
 *   (desktop/wiederherstellung.mjs), bevor die Datenbank geöffnet wird
 */
export const WIEDERHERSTELLUNG_ORDNER = 'wiederherstellung-stand';
export const WIEDERHERSTELLUNG_MARKE = 'wiederherstellung.json';

export type StandPruefung = {
	manifest: SchnappschussManifest;
	kennzahlen: Kennzahlen;
	fehler: string[];
	dateien: number;
};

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

	const soll = leseKennzahlen(
		ordner,
		manifest,
		manifest.datenbank.verschluesselt ? schluessel : null
	);
	const kopie = oeffneStand(
		db,
		ordner,
		manifest.datenbank.verschluesselt ? (schluessel ?? undefined) : undefined
	);
	try {
		const ok = kopie.db.$client.pragma('integrity_check', { simple: true });
		if (ok !== 'ok') fehler.push(`Datenbank beschädigt (${String(ok)}).`);
		const firma = desktopNutzer(kopie.db)?.firmaId;
		if (firma !== undefined) {
			const abweichungen = vergleicheKennzahlen(soll, kennzahlen(kopie.db, firma));
			if (abweichungen.length) fehler.push(`Kennzahlen weichen ab: ${abweichungen.join(' ')}`);
		}
	} finally {
		kopie.schliesse();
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
	return { manifest, kennzahlen: soll, fehler: fehler.slice(0, 20), dateien };
}

type Generation = { id: string; zeit: string; generation: string | null; dateien?: number };

/** Gesicherte Datenstände eines Ziels, neueste zuerst */
export async function listeGenerationen(
	basis: string,
	ziel: ResticZiel,
	passwort: string,
	signal?: AbortSignal
): Promise<Generation[]> {
	const lies = async (o: AufrufOptionen) => {
		const roh = (await restic(ziel, passwort, ['snapshots', '--json', '--tag', 'daten'], o)).stdout;
		const liste = JSON.parse(roh || '[]') as { short_id: string; time: string; tags?: string[] }[];
		return liste
			.map((s) => ({
				id: s.short_id,
				zeit: s.time,
				generation: s.tags?.find((t) => t.startsWith('gen:'))?.slice(4) ?? null
			}))
			.sort((a, b) => b.zeit.localeCompare(a.zeit));
	};
	return mitZiel(basis, ziel, lies, signal);
}

async function packeAus(
	basis: string,
	ziel: ResticZiel,
	passwort: string,
	schnappschuss: string,
	nach: string,
	signal?: AbortSignal
) {
	rmSync(nach, { recursive: true, force: true });
	mkdirSync(nach, { recursive: true });
	await mitZiel(
		basis,
		ziel,
		(o) =>
			restic(ziel, passwort, ['restore', schnappschuss, '--tag', 'daten', '--target', nach], o),
		signal
	);
}

// ------------------------------------------------------------------ Probe

const PROBE_ORDNER = 'sicherung-probe';

export type ProbeErgebnis = { ok: boolean; meldung: string; abgebrochen?: boolean };
const proben = new Map<number, { versprechen: Promise<ProbeErgebnis>; abbruch: AbortController }>();
/** Ziele, deren Probe gerade läuft oder wartet */
export const laufendeProben = () => [...proben.keys()];

/** Laufende Proben abbrechen (vor dem Beenden: die Sicherung geht vor). Zählt nicht als Fehlschlag. */
export function brichProbenAb() {
	for (const p of proben.values()) p.abbruch.abort();
}

/**
 * Wiederherstellungsprobe eines Ziels; trägt das Ergebnis in den Verlauf ein. Läuft nie neben einer
 * Sicherung oder anderen Probe; eine zweite Anforderung desselben Ziels bekommt dasselbe Ergebnis.
 */
export function pruefeZiel(db: DB, basis: string, zielId: number): Promise<ProbeErgebnis> {
	const schon = proben.get(zielId);
	if (schon) return schon.versprechen;
	const abbruch = new AbortController();
	const versprechen = nacheinander(() =>
		pruefeZielIntern(db, basis, zielId, abbruch.signal)
	).finally(() => proben.delete(zielId));
	proben.set(zielId, { versprechen, abbruch });
	return versprechen;
}

/** Fehler, die nichts über den Inhalt der Sicherung sagen: Die Probe war nur nicht möglich. */
const NICHT_MOEGLICH: FehlerArt[] = ['kein-archiv', 'nicht-erreichbar', 'gesperrt', 'abgebrochen'];

async function pruefeZielIntern(
	db: DB,
	basis: string,
	zielId: number,
	signal: AbortSignal
): Promise<ProbeErgebnis> {
	const z = zieleListe(db).find((x) => x.id === zielId);
	if (!z) throw new Error('Ziel nicht gefunden');
	const { passwort } = einstellungen(db);
	const rz = alsResticZiel(z);
	const beginn = new Date();
	const ordner = join(basis, PROBE_ORDNER);
	const schluessel =
		(globalThis as { __rechenschaftDbSchluessel?: string }).__rechenschaftDbSchluessel ?? null;
	let ok = false;
	let nichtMoeglich = false;
	let meldung: string;
	let generation: string | null = null;
	try {
		const pruefeArchiv = async (o: AufrufOptionen) => {
			await bereiteZielVor(basis, rz, passwort, o);
			// Struktur des Archivs und eine Stichprobe der Daten lesen
			await restic(rz, passwort, ['check', '--read-data-subset=5%'], o);
		};
		await mitZiel(basis, rz, pruefeArchiv, signal);
		const neueste = (await listeGenerationen(basis, rz, passwort, signal))[0];
		if (!neueste) throw new Error('Im Ziel liegt noch keine Sicherung.');
		generation = neueste.generation;
		await packeAus(basis, rz, passwort, neueste.id, ordner, signal);
		const p = pruefeStand(db, ordner, schluessel);
		p.fehler.push(...(await pruefeExportZu(basis, rz, passwort, generation, p, signal)));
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
			: `Stand vom ${stand}: ${p.fehler.slice(0, 20).join(' ')}`;
	} catch (e) {
		if (signal.aborted)
			return { ok: false, meldung: 'Die Probe wurde abgebrochen.', abgebrochen: true };
		nichtMoeglich = e instanceof ResticFehler && NICHT_MOEGLICH.includes(e.art);
		meldung = e instanceof Error ? e.message : String(e);
	} finally {
		rmSync(ordner, { recursive: true, force: true });
	}
	const jetzt = new Date();
	db.update(sicherungsZiele)
		.set({
			letzterProbeVersuchAm: jetzt,
			...(ok
				? { letzteProbeAm: jetzt, probeFehler: null }
				: nichtMoeglich
					? {}
					: { probeFehler: meldung.slice(0, 1000) })
		})
		.where(eq(sicherungsZiele.id, z.id))
		.run();
	protokolliereLauf(db, { art: 'probe', zielId: z.id, generation, beginn, ok, meldung });
	return { ok, meldung };
}

/** Den Export derselben Generation (nicht irgendeines älteren Laufs) vollständig lesen und vergleichen */
async function pruefeExportZu(
	basis: string,
	ziel: ResticZiel,
	passwort: string,
	generation: string | null,
	stand: StandPruefung,
	signal: AbortSignal
): Promise<string[]> {
	const fehlt = ['Der Export in offenen Formaten fehlt.'];
	if (generation === null) return fehlt;
	const aufgabe = async (o: AufrufOptionen) => {
		// Tags mit Komma: beide müssen passen
		const tag = `export,gen:${generation}`;
		const liste = JSON.parse(
			(await restic(ziel, passwort, ['snapshots', '--json', '--tag', tag], o)).stdout || '[]'
		) as unknown[];
		if (!liste.length) return fehlt;
		let abweichungen: string[] = [];
		await restic(ziel, passwort, ['dump', '--tag', tag, 'latest', `/${EXPORT_NAME}`], {
			...o,
			verarbeite: async (strom) => {
				abweichungen = await pruefeExport(strom, {
					generation,
					kennzahlen: stand.kennzahlen,
					fehlend: stand.manifest.fehlend.length
				});
			}
		});
		return abweichungen;
	};
	return mitZiel(basis, ziel, aufgabe, signal);
}

/** Fällig ist eine Probe 30 Tage nach der letzten bestandenen … */
const PROBE_ALLE_MS = 30 * 86_400_000;
/** … und nach einem Fehlschlag frühestens nach einem Tag erneut (volles Auspacken kostet Zeit und Netz) */
const PROBE_WIEDERHOLEN_MS = 86_400_000;

/**
 * Nächstes Ziel für eine Probe, sonst null. Zuerst das mit dem ältesten Versuch: Ein Ziel, dessen
 * Probe dauernd scheitert, hält die anderen nicht auf.
 */
export function faelligeProbe(db: DB, jetzt = Date.now()) {
	const zeit = (d: Date | null) => d?.getTime() ?? 0;
	const kandidaten = zieleListe(db)
		.filter((z) => z.aktiv && z.letzteSicherungAm)
		.filter((z) => z.probeFehler || jetzt - zeit(z.letzteProbeAm) > PROBE_ALLE_MS)
		.filter((z) => jetzt - zeit(z.letzterProbeVersuchAm) > PROBE_WIEDERHOLEN_MS)
		.sort(
			(a, b) =>
				zeit(a.letzterProbeVersuchAm) - zeit(b.letzterProbeVersuchAm) ||
				zeit(a.letzteProbeAm) - zeit(b.letzteProbeAm)
		);
	return kandidaten[0] ?? null;
}

/** Monatliche Probe aus dem Zeitplan; ein Fehlschlag meldet sich über das Betriebssystem */
export async function fuehreFaelligeProbeDurch(db: DB, basis: string) {
	const ziel = faelligeProbe(db);
	if (!ziel) return null;
	const r = await pruefeZiel(db, basis, ziel.id);
	if (!r.ok && !r.abgebrochen)
		systemMelder()?.({
			titel: 'Wiederherstellungsprobe fehlgeschlagen',
			text: `${ziel.name}: ${r.meldung.slice(0, 120)}`,
			url: '/einstellungen/datensicherung'
		});
	return r;
}

/**
 * Beim Start: Arbeitsordner abgebrochener Läufe entfernen (Stand, Probe, SSH-Schlüssel). Ein zur
 * Wiederherstellung ausgepackter Stand bleibt, solange die Hülle ihn noch eintauschen soll.
 */
export function raeumeSicherungsResteAuf(basis: string) {
	const weg = [STAND_ORDNER, PROBE_ORDNER];
	if (!existsSync(join(basis, WIEDERHERSTELLUNG_MARKE))) weg.push(WIEDERHERSTELLUNG_ORDNER);
	for (const o of weg) rmSync(join(basis, o), { recursive: true, force: true });
	const ssh = join(basis, 'sicherung-ssh');
	if (existsSync(ssh))
		for (const n of readdirSync(ssh))
			if (n.startsWith('schluessel-')) rmSync(join(ssh, n), { force: true });
}

// ------------------------------------------------------------------ Wiederherstellung (frischer Rechner)

/** Schlüssel vom Notfallblatt: Leerzeichen und Bindestriche egal, 64 Hex-Zeichen */
export function leseSchluessel(eingabe: string) {
	const hex = eingabe.replace(/[\s-]/g, '').toLowerCase();
	return /^[0-9a-f]{64}$/.test(hex) ? hex : null;
}

/**
 * Packt einen Stand aus und prüft ihn mit dem Schlüssel vom Notfallblatt. Der aktuelle (leere) Bestand
 * bleibt unberührt; die Marke zum Eintauschen setzt erst die Hülle, wenn der Schlüssel abgelegt ist.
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
	try {
		await packeAus(basis, ziel, passwort, schnappschuss, ordner);
		const p = pruefeStand(db, ordner, schluessel);
		if (p.fehler.length)
			throw new Error(`Die Sicherung ist nicht vollständig in Ordnung: ${p.fehler.join(' ')}`);
		// Ohne Passwortdatei aus der Sicherung: Der Schlüssel kommt in den Schlüsselbund dieses Rechners
		rmSync(join(ordner, 'passwort.json'), { force: true });
		return p;
	} catch (e) {
		verwerfeWiederherstellung(basis);
		throw e;
	}
}

/** Ausgepackten Stand entfernen, z. B. wenn sich der Schlüssel nicht ablegen ließ */
export const verwerfeWiederherstellung = (basis: string) =>
	rmSync(join(basis, WIEDERHERSTELLUNG_ORDNER), { recursive: true, force: true });

function leseHinweis<T>(basis: string, name: string): T | null {
	try {
		return JSON.parse(readFileSync(join(basis, name), 'utf8')) as T;
	} catch {
		return null;
	}
}

/** Nach einer gelungenen Übernahme (desktop/wiederherstellung.mjs) */
export const wiederhergestelltHinweis = (basis: string) =>
	leseHinweis<{ erstelltAm: string; dateien: number; am: string }>(basis, 'wiederhergestellt.json');

/** Warum die letzte Übernahme nicht zustande kam; der vorherige Bestand ist dann unverändert da */
export const wiederherstellungsFehler = (basis: string) =>
	leseHinweis<{ grund: string; am: string }>(basis, 'wiederherstellung-fehler.json');
