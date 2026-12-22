/**
 * Speicherplatz aufräumen, ohne zugeordnete Dokumente anzufassen:
 * - Import-Zwischenordner (import-tmp/), die älter als 1 Tag sind – z. B. wenn nach der Vorschau
 *   nicht importiert wurde.
 * - Verwaiste Dateien unter dateien/, zu denen es keinen Datensatz gibt (entstehen z. B., wenn ein
 *   Import mittendrin abbricht und die Datenbank-Transaktion zurückgerollt wird). Sie wandern
 *   erst in den Papierkorb und werden nach 30 Tagen endgültig gelöscht.
 * - Umgekehrt kommen Dateien aus dem Papierkorb zurück, die die Datenbank kennt und die in der Ablage
 *   fehlen (bis 0.1.0-alpha.3 nach dem Wechsel von Windows auf macOS oder Linux, siehe ablagePfad).
 */
import {
	existsSync,
	mkdirSync,
	readdirSync,
	renameSync,
	rmdirSync,
	rmSync,
	statSync
} from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import type { DB } from './db/oeffnen';
import { dateien } from './db/schema';
import { ablagePfad, pfadInAblage } from './dateien';
import { raeumeImportOrdnerAuf } from './importRechnungen';

const TAG = 24 * 60 * 60 * 1000;

function alleDateien(ordner: string): string[] {
	if (!existsSync(ordner)) return [];
	return readdirSync(ordner, { withFileTypes: true }).flatMap((e) => {
		const p = join(ordner, e.name);
		return e.isDirectory() ? alleDateien(p) : e.isFile() ? [p] : [];
	});
}

function leereOrdnerEntfernen(ordner: string, wurzel: string) {
	if (!existsSync(ordner)) return;
	for (const e of readdirSync(ordner, { withFileTypes: true }))
		if (e.isDirectory()) leereOrdnerEntfernen(join(ordner, e.name), wurzel);
	if (ordner !== wurzel && readdirSync(ordner).length === 0) rmdirSync(ordner);
}

const posix = (p: string) => p.split(sep).join('/');

/** Von der Datenbank benötigte Dateien aus dem Papierkorb zurücklegen; vorhandene bleiben unberührt */
function holeAusPapierkorb(basis: string, korb: string, bekannt: Set<string>) {
	if (!existsSync(korb)) return 0;
	const tage = readdirSync(korb).sort().reverse(); // neueste zuerst
	let zurueck = 0;
	for (const rel of bekannt) {
		let ziel: string;
		try {
			ziel = pfadInAblage(basis, rel);
		} catch {
			continue;
		}
		if (existsSync(ziel)) continue;
		const quelle = tage.map((t) => join(korb, t, rel)).find((p) => existsSync(p));
		if (!quelle) continue;
		mkdirSync(dirname(ziel), { recursive: true });
		renameSync(quelle, ziel);
		zurueck++;
	}
	return zurueck;
}

export function raeumeAuf(db: DB, basis: string, jetzt = Date.now()) {
	raeumeImportOrdnerAuf(basis);

	const bekannt = new Set(
		db
			.select({ p: dateien.pfad })
			.from(dateien)
			.all()
			.map((r) => ablagePfad(r.p))
	);
	const wurzel = join(basis, 'dateien');
	const korb = join(basis, 'papierkorb');
	const zurueck = holeAusPapierkorb(basis, korb, bekannt);
	let verschoben = 0;
	for (const voll of alleDateien(wurzel)) {
		const rel = posix(relative(basis, voll));
		if (bekannt.has(rel)) continue;
		// Frische Dateien auslassen: sie können zu einer gerade laufenden Speicherung gehören.
		if (jetzt - statSync(voll).mtimeMs < TAG) continue;
		const ziel = join(korb, new Date(jetzt).toISOString().slice(0, 10), rel);
		mkdirSync(dirname(ziel), { recursive: true });
		renameSync(voll, ziel);
		verschoben++;
	}
	leereOrdnerEntfernen(wurzel, wurzel);

	let geloescht = 0;
	if (existsSync(korb))
		for (const d of readdirSync(korb)) {
			const p = join(korb, d);
			if (jetzt - statSync(p).mtimeMs > 30 * TAG) {
				rmSync(p, { recursive: true, force: true });
				geloescht++;
			}
		}
	return { verschoben, geloescht, zurueck };
}

/** Einmal kurz nach dem Start und dann täglich. Mehrfachstart (Dev-Reload) wird verhindert. */
export function starteAufraeumen(db: DB, basis: string) {
	const g = globalThis as { __rechenschaftAufraeumen?: boolean };
	if (g.__rechenschaftAufraeumen) return;
	g.__rechenschaftAufraeumen = true;
	const lauf = () => {
		try {
			const r = raeumeAuf(db, basis);
			if (r.verschoben || r.geloescht || r.zurueck)
				console.log(
					`Aufräumen: ${r.verschoben} verwaiste Dateien in den Papierkorb, ${r.geloescht} alte Papierkorb-Ordner gelöscht, ${r.zurueck} Dateien zurückgeholt`
				);
		} catch (e) {
			console.error('Aufräumen fehlgeschlagen:', e);
		}
	};
	setTimeout(lauf, 60_000).unref();
	setInterval(lauf, TAG).unref();
}
