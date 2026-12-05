import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { ausAblage, zurAblage } from './dateiKrypto';

/**
 * Hochgeladene Importdateien (import-tmp/) verschlüsselt ablegen (Plan S4, Prüfberichte 23.11.2026):
 * Große Exporte kommen in Teilen. Jeder Teil wird für sich verschlüsselt (dateiKrypto, AES-256-GCM)
 * und mit vorangestellter Länge angehängt. Ohne Datenschlüssel (Entwicklung) bleiben die Blöcke
 * Klartext; das Format ist dasselbe.
 *
 *   RSIMPRT1 | Länge (4 Byte, BE) | Block | Länge | Block | …
 */
const KOPF = Buffer.from('RSIMPRT1', 'latin1');

function block(inhalt: Buffer) {
	const b = zurAblage(inhalt);
	const laenge = Buffer.alloc(4);
	laenge.writeUInt32BE(b.length);
	return Buffer.concat([laenge, b]);
}

/** Teil 0 legt die Datei an, weitere Teile hängen an */
export function schreibeImportTeil(pfad: string, inhalt: Buffer, erster: boolean) {
	if (erster) writeFileSync(pfad, Buffer.concat([KOPF, block(inhalt)]), { mode: 0o600 });
	else appendFileSync(pfad, block(inhalt));
}

/** Liest eine Importdatei; ältere Klartextdateien (ohne Kopf) unverändert */
export function leseImportDatei(pfad: string): Buffer {
	const roh = readFileSync(pfad);
	if (roh.length < KOPF.length || !roh.subarray(0, KOPF.length).equals(KOPF)) return roh;
	const teile: Buffer[] = [];
	let i = KOPF.length;
	while (i < roh.length) {
		if (i + 4 > roh.length) throw new Error('Importdatei ist unvollständig.');
		const laenge = roh.readUInt32BE(i);
		i += 4;
		if (i + laenge > roh.length) throw new Error('Importdatei ist unvollständig.');
		teile.push(ausAblage(roh.subarray(i, i + laenge)));
		i += laenge;
	}
	return Buffer.concat(teile);
}
