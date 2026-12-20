/**
 * Prüft einen Vollexport, während er durchläuft (Wiederherstellungsprobe, ADR 0012): Jeder Eintrag
 * wird gelesen und geprüft, im Speicher liegt immer nur eine Datei, auf der Platte keine.
 *
 * Gelesen wird der Reihe nach über die lokalen Köpfe. Das geht, weil zip.ts die Größen dort schon
 * einträgt und nicht komprimiert – der Export kommt ja aus diesem Programm.
 */
import { createHash } from 'node:crypto';
import { leseCsv } from './csv';
import { vergleicheKennzahlen, type Kennzahlen } from './kennzahlen';
import type { Manifest } from './vollexport';
import { crc32 } from './zip';

const LOKALER_KOPF = 0x04034b50;
const ZENTRALVERZEICHNIS = 0x02014b50;
const ENDE = 0x06054b50;
/** Grenze je Eintrag – schützt vor einer unsinnigen Größenangabe in einem beschädigten Strom */
const HOECHSTGROESSE = 2 * 1024 ** 3;

/** Liest feste Längen aus einem Strom beliebig geschnittener Teile */
class Leser {
	#teile: Buffer[] = [];
	#laenge = 0;
	#quelle: AsyncIterator<Buffer>;
	constructor(quelle: AsyncIterable<Buffer>) {
		this.#quelle = quelle[Symbol.asyncIterator]();
	}
	async lies(n: number): Promise<Buffer> {
		while (this.#laenge < n) {
			const { value, done } = await this.#quelle.next();
			if (done) throw new Error('Der Export ist unvollständig.');
			this.#teile.push(value);
			this.#laenge += value.length;
		}
		const alles = this.#teile.length === 1 ? this.#teile[0] : Buffer.concat(this.#teile);
		this.#teile = alles.length > n ? [alles.subarray(n)] : [];
		this.#laenge = alles.length - n;
		return alles.subarray(0, n);
	}
	/** Rest bis zum Ende lesen (restic soll regulär enden); liefert die letzten Bytes */
	async rest(): Promise<Buffer> {
		let ende = Buffer.concat(this.#teile).subarray(-64);
		for (;;) {
			const { value, done } = await this.#quelle.next();
			if (done) return ende;
			ende = Buffer.concat([ende, value]).subarray(-64);
		}
	}
}

export type ExportErwartung = { generation: string; kennzahlen: Kennzahlen; fehlend: number };

/** Liefert die Abweichungen als lesbare Sätze; leer = der Export ist vollständig und passt. */
export async function pruefeExport(
	strom: AsyncIterable<Buffer>,
	soll: ExportErwartung
): Promise<string[]> {
	const leser = new Leser(strom);
	const fehler: string[] = [];
	const summen = new Map<string, string>();
	const zeilen = new Map<string, number>();
	let manifest: Manifest | null = null;
	for (;;) {
		const signatur = (await leser.lies(4)).readUInt32LE(0);
		if (signatur === ZENTRALVERZEICHNIS) break;
		if (signatur !== LOKALER_KOPF) throw new Error('Der Export ist beschädigt.');
		const kopf = await leser.lies(26);
		const methode = kopf.readUInt16LE(4);
		const crc = kopf.readUInt32LE(10);
		const gepackt = kopf.readUInt32LE(14);
		const groesse = kopf.readUInt32LE(18);
		if (methode !== 0 || gepackt !== groesse || groesse > HOECHSTGROESSE)
			throw new Error('Der Export ist beschädigt.');
		const name = (await leser.lies(kopf.readUInt16LE(22))).toString('utf8');
		await leser.lies(kopf.readUInt16LE(24));
		const inhalt = await leser.lies(groesse);
		// Beschädigtes nicht weiter deuten (ein zerstörtes Manifest wäre kein gültiges JSON)
		if (crc32(inhalt) !== crc) fehler.push(`Export: ${name} ist beschädigt.`);
		else if (name === 'manifest.json') manifest = JSON.parse(inhalt.toString('utf8')) as Manifest;
		else if (name.startsWith('daten/'))
			zeilen.set(name.slice(6, -4), leseCsv(inhalt.toString('utf8')).zeilen.length);
		else summen.set(name, createHash('sha256').update(inhalt).digest('hex'));
	}
	const schluss = await leser.rest();
	if (schluss.length < 22 || schluss.readUInt32LE(schluss.length - 22) !== ENDE)
		fehler.push('Export: Das Inhaltsverzeichnis ist unvollständig.');
	if (!manifest) return [...fehler, 'Im Export fehlt das Manifest.'];

	for (const [name, hash] of Object.entries(manifest.hashes ?? {}))
		if (summen.get(name) !== hash) fehler.push(`Export: ${name} fehlt oder weicht ab.`);
	for (const [tabelle, n] of Object.entries(manifest.tabellen ?? {}))
		if (zeilen.get(tabelle) !== n)
			fehler.push(`Export: Tabelle ${tabelle} mit ${zeilen.get(tabelle) ?? 0} statt ${n} Zeilen.`);
	if (!soll.fehlend && manifest.warnungen?.length)
		fehler.push(`Export: ${manifest.warnungen.length} Datei(en) fehlen oder weichen ab.`);
	// Exporte aus Versionen vor der gemeinsamen Generation konnten einen neueren Stand enthalten als
	// der Datenstand daneben; verglichen wird erst, wenn beide ihre Generation nennen.
	if (manifest.generation !== undefined) {
		if (manifest.generation !== soll.generation)
			fehler.push('Export und Datenstand stammen aus verschiedenen Sicherungen.');
		if (manifest.kennzahlen)
			for (const a of vergleicheKennzahlen(soll.kennzahlen, manifest.kennzahlen))
				fehler.push(`Export weicht vom Datenstand ab: ${a}`);
		else fehler.push('Im Export fehlen die Kennzahlen.');
	}
	return fehler;
}
