/**
 * Verschlüsselung der abgelegten Dateien (Belege, archivierte PDFs und XML) – Plan 4.3, ADR 0008.
 *
 * In der Desktop-App liegt ein Datenschlüssel vor (siehe desktop/schluessel.mjs); daraus wird per
 * HKDF ein eigener Dateischlüssel abgeleitet. Jede Datei wird einzeln mit AES-256-GCM verschlüsselt:
 *
 *   „RSDATEI1“ (8 Byte) · IV (12 Byte) · Tag (16 Byte) · verschlüsselter Inhalt
 *
 * Ohne Datenschlüssel (Serverbetrieb mit Docker) bleibt alles wie bisher im Klartext. Gelesen werden
 * beide Formen; Prüfsummen in der Datenbank beziehen sich immer auf den Klartext.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import {
	closeSync,
	existsSync,
	openSync,
	readdirSync,
	readFileSync,
	readSync,
	renameSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';

const KENNUNG = Buffer.from('RSDATEI1', 'latin1');
const IV_LAENGE = 12;
const TAG_LAENGE = 16;
const KOPF = KENNUNG.length + IV_LAENGE + TAG_LAENGE;
const ZWECK = 'rechenschaft-dateien-v1';
/** Zwischendatei beim Umschlüsseln des Bestands (wird danach umbenannt). */
const NEU_ENDUNG = '.rs-verschluesselt-neu';

let schluessel: Buffer | null | undefined;

function leite(hex: string | undefined | null): Buffer | null {
	if (!hex) return null;
	return Buffer.from(hkdfSync('sha256', Buffer.from(hex, 'hex'), Buffer.alloc(0), ZWECK, 32));
}

/** Dateischlüssel zu einem bestimmten Datenschlüssel (Probe, Wiederherstellung aus einer Sicherung) */
export const dateiSchluesselAus = (hex: string | null) => leite(hex);

/** Dateischlüssel der laufenden App, oder null ohne Datenschlüssel (dann Klartext). */
export function dateiSchluessel(): Buffer | null {
	if (schluessel === undefined)
		schluessel = leite(
			(globalThis as { __rechenschaftDbSchluessel?: string }).__rechenschaftDbSchluessel
		);
	return schluessel;
}

/** Nur für Tests: Datenschlüssel (Hex) setzen oder mit null abschalten. */
export function setzeDatenschluesselFuerTests(hex: string | null) {
	schluessel = leite(hex);
}

export const istVerschluesselt = (roh: Buffer) =>
	roh.length >= KOPF && roh.subarray(0, KENNUNG.length).equals(KENNUNG);

/** Inhalt für die Ablage: verschlüsselt, wenn ein Schlüssel vorliegt, sonst unverändert. */
export function zurAblage(inhalt: Buffer, k = dateiSchluessel()): Buffer {
	if (!k) return inhalt;
	const iv = randomBytes(IV_LAENGE);
	const c = createCipheriv('aes-256-gcm', k, iv);
	c.setAAD(KENNUNG);
	const daten = Buffer.concat([c.update(inhalt), c.final()]);
	return Buffer.concat([KENNUNG, iv, c.getAuthTag(), daten]);
}

/** Inhalt aus der Ablage: entschlüsselt verschlüsselte Dateien, Klartext bleibt unverändert. */
export function ausAblage(roh: Buffer, k = dateiSchluessel()): Buffer {
	if (!istVerschluesselt(roh)) return roh;
	if (!k) throw new Error('Die Datei ist verschlüsselt, aber es liegt kein Schlüssel vor.');
	const iv = roh.subarray(KENNUNG.length, KENNUNG.length + IV_LAENGE);
	const tag = roh.subarray(KENNUNG.length + IV_LAENGE, KOPF);
	const d = createDecipheriv('aes-256-gcm', k, iv);
	d.setAAD(KENNUNG);
	d.setAuthTag(tag);
	try {
		return Buffer.concat([d.update(roh.subarray(KOPF)), d.final()]);
	} catch (e) {
		throw new Error(
			'Die Datei lässt sich nicht entschlüsseln (beschädigt oder falscher Schlüssel).',
			{
				cause: e
			}
		);
	}
}

function kopfIstVerschluesselt(pfad: string) {
	const fd = openSync(pfad, 'r');
	try {
		const kopf = Buffer.alloc(KOPF);
		return istVerschluesselt(kopf.subarray(0, readSync(fd, kopf, 0, KOPF, 0)));
	} finally {
		closeSync(fd);
	}
}

function alleDateien(ordner: string): string[] {
	if (!existsSync(ordner)) return [];
	return readdirSync(ordner, { withFileTypes: true }).flatMap((e) => {
		const p = join(ordner, e.name);
		return e.isDirectory() ? alleDateien(p) : e.isFile() ? [p] : [];
	});
}

/**
 * Verschlüsselt beim Start alle noch unverschlüsselten Dateien unter dateien/ und papierkorb/
 * (Bestand aus der Zeit vor der Verschlüsselung oder aus einer Übernahme). Jede Datei wird erst
 * verschlüsselt daneben geschrieben und dann über das Original umbenannt – ein Abbruch hinterlässt
 * nie eine halbe Datei. Ohne Schlüssel passiert nichts. Liefert die Zahl der umgestellten Dateien.
 */
export function verschluesseleBestand(basis: string, k = dateiSchluessel()): number {
	if (!k) return 0;
	let anzahl = 0;
	for (const ordner of ['dateien', 'papierkorb'])
		for (const pfad of alleDateien(join(basis, ordner))) {
			if (pfad.endsWith(NEU_ENDUNG)) {
				rmSync(pfad, { force: true }); // Rest eines abgebrochenen Laufs
				continue;
			}
			if (kopfIstVerschluesselt(pfad)) continue;
			const neu = pfad + NEU_ENDUNG;
			writeFileSync(neu, zurAblage(readFileSync(pfad), k), { flag: 'w' });
			renameSync(neu, pfad);
			anzahl++;
		}
	return anzahl;
}
