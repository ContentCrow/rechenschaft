/**
 * ZIP lesen (Methoden „store“ und „deflate“, ohne ZIP64/Verschlüsselung).
 *
 * Abgesichert gegen ZIP-Bomben (Plan 4.5): Zahl der Einträge, Größe je Datei, Gesamtgröße und
 * Kompressionsverhältnis werden **vor** dem Entpacken am Zentralverzeichnis geprüft. Beim Entpacken
 * darf ein Eintrag nicht größer werden als angegeben – eine geschönte Größenangabe fällt also auf,
 * bevor der Speicher vollläuft.
 */
import { inflateRawSync } from 'node:zlib';
import { crc32 } from './zip';

export interface ZipDatei {
	name: string;
	/** Angegebene (und beim Entpacken erzwungene) Größe in Byte. */
	groesse: number;
	inhalt: () => Buffer;
}

export interface ZipGrenzen {
	/** Höchstzahl der Einträge */
	eintraege: number;
	/** Höchstgröße eines entpackten Eintrags in Byte */
	datei: number;
	/** Höchstgröße aller entpackten Einträge zusammen in Byte */
	gesamt: number;
	/** Höchstes Verhältnis entpackt : gepackt (geprüft ab 1 MB entpackt) */
	verhaeltnis: number;
}

const MB = 1024 * 1024;

/** Für Vollexporte und Importvorlagen: viele Belege, aber kaum komprimierbar (PDF, Bilder). */
export const ZIP_GRENZEN: ZipGrenzen = {
	eintraege: 100_000,
	datei: 512 * MB,
	gesamt: 8 * 1024 * MB,
	verhaeltnis: 200
};

/** Für Office-Dateien (XLSX, DOCX): klein, aber XML lässt sich stark packen. */
export const OFFICE_GRENZEN: ZipGrenzen = {
	eintraege: 10_000,
	datei: 100 * MB,
	gesamt: 250 * MB,
	verhaeltnis: 200
};

const mb = (n: number) => `${Math.round(n / MB)} MB`;

export function leseZip(zip: Buffer, grenzen: ZipGrenzen = ZIP_GRENZEN): ZipDatei[] {
	let ende = -1;
	for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 65535); i--)
		if (zip.readUInt32LE(i) === 0x06054b50) {
			ende = i;
			break;
		}
	if (ende < 0) throw new Error('Keine gültige ZIP-Datei');
	const anzahl = zip.readUInt16LE(ende + 10);
	let p = zip.readUInt32LE(ende + 16);
	if (p === 0xffffffff || anzahl === 0xffff) throw new Error('ZIP64 wird nicht unterstützt');
	if (anzahl > grenzen.eintraege)
		throw new Error(`Die ZIP-Datei enthält zu viele Einträge (höchstens ${grenzen.eintraege}).`);
	const dateien: ZipDatei[] = [];
	let summe = 0;
	for (let n = 0; n < anzahl; n++) {
		if (p + 46 > zip.length || zip.readUInt32LE(p) !== 0x02014b50)
			throw new Error('ZIP-Verzeichnis beschädigt');
		const flags = zip.readUInt16LE(p + 8);
		const methode = zip.readUInt16LE(p + 10);
		const crc = zip.readUInt32LE(p + 16);
		const gepackt = zip.readUInt32LE(p + 20);
		const groesse = zip.readUInt32LE(p + 24);
		const nameLaenge = zip.readUInt16LE(p + 28);
		const extra = zip.readUInt16LE(p + 30);
		const kommentar = zip.readUInt16LE(p + 32);
		const versatz = zip.readUInt32LE(p + 42);
		const name = zip
			.subarray(p + 46, p + 46 + nameLaenge)
			.toString(flags & 0x800 ? 'utf8' : 'latin1');
		p += 46 + nameLaenge + extra + kommentar;
		if (name.endsWith('/')) continue;
		if (flags & 0x1) throw new Error(`${name}: verschlüsselte Einträge werden nicht unterstützt`);
		if (methode !== 0 && methode !== 8)
			throw new Error(`${name}: Kompressionsmethode ${methode} nicht unterstützt`);
		if (groesse > grenzen.datei)
			throw new Error(`${name}: entpackt zu groß (höchstens ${mb(grenzen.datei)}).`);
		summe += groesse;
		if (summe > grenzen.gesamt)
			throw new Error(`Die ZIP-Datei ist entpackt zu groß (höchstens ${mb(grenzen.gesamt)}).`);
		if (groesse > MB && groesse > Math.max(gepackt, 1) * grenzen.verhaeltnis)
			throw new Error(`${name}: ungewöhnlich stark komprimiert – Datei wird nicht entpackt.`);
		if (methode === 0 && gepackt !== groesse)
			throw new Error(`${name}: Größenangaben widersprechen sich – Datei beschädigt`);
		dateien.push({
			name,
			groesse,
			inhalt: () => {
				if (versatz + 30 > zip.length || zip.readUInt32LE(versatz) !== 0x04034b50)
					throw new Error(`${name}: Eintrag beschädigt`);
				const start =
					versatz + 30 + zip.readUInt16LE(versatz + 26) + zip.readUInt16LE(versatz + 28);
				if (start + gepackt > zip.length) throw new Error(`${name}: Eintrag beschädigt`);
				const roh = zip.subarray(start, start + gepackt);
				let daten: Buffer;
				try {
					daten =
						methode === 0
							? Buffer.from(roh)
							: inflateRawSync(roh, { maxOutputLength: Math.max(groesse, 1) });
				} catch (e) {
					throw new Error(`${name}: lässt sich nicht entpacken oder ist größer als angegeben`, {
						cause: e
					});
				}
				if (daten.length !== groesse || crc32(daten) !== crc)
					throw new Error(`${name}: Prüfsumme stimmt nicht – Datei beschädigt`);
				return daten;
			}
		});
	}
	return dateien;
}

/**
 * Prüft eine Office-Datei (XLSX, DOCX) vollständig, bevor eine Bibliothek sie entpackt: Grenzen
 * wie oben, und jeder Eintrag wird probehalber entpackt (mit erzwungener Höchstgröße).
 */
export function pruefeOfficeDatei(daten: Buffer) {
	for (const d of leseZip(daten, OFFICE_GRENZEN)) d.inhalt();
}
