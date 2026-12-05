/**
 * Minimaler ZIP-Schreiber (Methode „store“, ohne Kompression – PDFs und Fotos sind ohnehin
 * komprimiert). Dateinamen in UTF-8 (Flag 11), damit Umlaute korrekt ankommen. Kein ZIP64:
 * Grenze 4 GB bzw. 65.535 Dateien – für einen Jahres-Export weit genug.
 */

const CRC_TABELLE = (() => {
	const t = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		t[n] = c >>> 0;
	}
	return t;
})();

export function crc32(daten: Uint8Array): number {
	let c = 0xffffffff;
	for (let i = 0; i < daten.length; i++) c = CRC_TABELLE[(c ^ daten[i]) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

function dosZeit(d: Date) {
	return {
		zeit: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
		datum: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
	};
}

export interface ZipEintrag {
	name: string;
	inhalt: Buffer;
	datum?: Date;
}

/**
 * ZIP als Folge von Teilen: Jeder Eintrag wird erst beim Schreiben gebraucht, das Inhaltsverzeichnis
 * kommt am Ende. So passt auch ein großer Export durch einen Strom (Sicherung, Download), ohne das
 * ganze Archiv im Speicher zu halten – nur jeweils eine Datei.
 */
export function* zipTeile(eintraege: Iterable<ZipEintrag>): Generator<Buffer> {
	const zentral: Buffer[] = [];
	let versatz = 0;
	let anzahl = 0;
	for (const e of eintraege) {
		const name = Buffer.from(e.name, 'utf8');
		const crc = crc32(e.inhalt);
		const { zeit, datum } = dosZeit(e.datum ?? new Date());
		const kopf = Buffer.alloc(30);
		kopf.writeUInt32LE(0x04034b50, 0);
		kopf.writeUInt16LE(20, 4);
		kopf.writeUInt16LE(0x0800, 6);
		kopf.writeUInt16LE(0, 8);
		kopf.writeUInt16LE(zeit, 10);
		kopf.writeUInt16LE(datum, 12);
		kopf.writeUInt32LE(crc, 14);
		kopf.writeUInt32LE(e.inhalt.length, 18);
		kopf.writeUInt32LE(e.inhalt.length, 22);
		kopf.writeUInt16LE(name.length, 26);
		kopf.writeUInt16LE(0, 28);
		if (versatz + kopf.length + name.length + e.inhalt.length > 0xffffffff || anzahl >= 0xffff)
			throw new Error('Export zu groß für ein ZIP ohne ZIP64');
		yield Buffer.concat([kopf, name]);
		yield e.inhalt;

		const z = Buffer.alloc(46);
		z.writeUInt32LE(0x02014b50, 0);
		z.writeUInt16LE(20, 4);
		z.writeUInt16LE(20, 6);
		z.writeUInt16LE(0x0800, 8);
		z.writeUInt16LE(0, 10);
		z.writeUInt16LE(zeit, 12);
		z.writeUInt16LE(datum, 14);
		z.writeUInt32LE(crc, 16);
		z.writeUInt32LE(e.inhalt.length, 20);
		z.writeUInt32LE(e.inhalt.length, 24);
		z.writeUInt16LE(name.length, 28);
		// Extra, Kommentar, Disk, interne/externe Attribute = 0
		z.writeUInt32LE(versatz, 42);
		zentral.push(z, name);
		versatz += kopf.length + name.length + e.inhalt.length;
		anzahl++;
	}
	const zentralGroesse = zentral.reduce((s, b) => s + b.length, 0);
	if (versatz + zentralGroesse > 0xffffffff)
		throw new Error('Export zu groß für ein ZIP ohne ZIP64');
	const ende = Buffer.alloc(22);
	ende.writeUInt32LE(0x06054b50, 0);
	ende.writeUInt16LE(anzahl, 8);
	ende.writeUInt16LE(anzahl, 10);
	ende.writeUInt32LE(zentralGroesse, 12);
	ende.writeUInt32LE(versatz, 16);
	yield* zentral;
	yield ende;
}

export function erzeugeZip(eintraege: Iterable<ZipEintrag>): Buffer {
	return Buffer.concat([...zipTeile(eintraege)]);
}
