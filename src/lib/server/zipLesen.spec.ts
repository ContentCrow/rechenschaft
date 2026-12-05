import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { crc32, erzeugeZip } from './zip';
import { leseZip, OFFICE_GRENZEN, pruefeOfficeDatei, ZIP_GRENZEN } from './zipLesen';
import { leseExcel } from './import';
import { PDFJS_SICHER } from './pdfText';

/** Ein Deflate-Eintrag; `angabe` überschreibt die angegebene Größe (für geschönte Archive). */
function zipMit(inhalt: Buffer, angabe = inhalt.length, name = 'a.xml') {
	const gepackt = deflateRawSync(inhalt);
	const n = Buffer.from(name);
	const kopf = (sig: number, laenge: number) => {
		const b = Buffer.alloc(laenge);
		b.writeUInt32LE(sig, 0);
		return b;
	};
	const lokal = kopf(0x04034b50, 30);
	lokal.writeUInt16LE(8, 8);
	lokal.writeUInt32LE(crc32(inhalt), 14);
	lokal.writeUInt32LE(gepackt.length, 18);
	lokal.writeUInt32LE(angabe, 22);
	lokal.writeUInt16LE(n.length, 26);
	const zentral = kopf(0x02014b50, 46);
	zentral.writeUInt16LE(8, 10);
	zentral.writeUInt32LE(crc32(inhalt), 16);
	zentral.writeUInt32LE(gepackt.length, 20);
	zentral.writeUInt32LE(angabe, 24);
	zentral.writeUInt16LE(n.length, 28);
	const ende = kopf(0x06054b50, 22);
	ende.writeUInt16LE(1, 8);
	ende.writeUInt16LE(1, 10);
	ende.writeUInt32LE(46 + n.length, 12);
	ende.writeUInt32LE(30 + n.length + gepackt.length, 16);
	return Buffer.concat([lokal, n, gepackt, zentral, n, ende]);
}

describe('ZIP-Eingaben absichern', () => {
	const MB = 1024 * 1024;

	it('lehnt extrem komprimierte Einträge ab, bevor entpackt wird', () => {
		// 20 MB Nullen packen auf wenige KB – klassische ZIP-Bombe
		const zip = zipMit(Buffer.alloc(20 * MB));
		expect(zip.length).toBeLessThan(100_000);
		expect(() => leseZip(zip)).toThrow(/ungewöhnlich stark komprimiert/);
	});

	it('eine geschönte Größenangabe fällt beim Entpacken auf, ohne den Speicher zu füllen', () => {
		// Angegeben 1000 Byte, tatsächlich 5 MB
		const zip = zipMit(Buffer.alloc(5 * MB, 'a'), 1000);
		const [d] = leseZip(zip);
		expect(() => d.inhalt()).toThrow(/größer als angegeben/);
	});

	it('begrenzt Einzel- und Gesamtgröße sowie die Zahl der Einträge', () => {
		const klein = { ...ZIP_GRENZEN, verhaeltnis: 1e9 };
		expect(() => leseZip(zipMit(Buffer.alloc(3 * MB, 'b')), { ...klein, datei: 2 * MB })).toThrow(
			/entpackt zu groß \(höchstens 2 MB\)/
		);
		const zwei = erzeugeZip([
			{ name: 'a.bin', inhalt: Buffer.alloc(MB) },
			{ name: 'b.bin', inhalt: Buffer.alloc(MB) }
		]);
		expect(() => leseZip(zwei, { ...klein, gesamt: 1.5 * MB })).toThrow(
			/ZIP-Datei ist entpackt zu groß/
		);
		expect(() => leseZip(zwei, { ...klein, eintraege: 1 })).toThrow(/zu viele Einträge/);
		expect(leseZip(zwei, klein).map((d) => d.inhalt().length)).toEqual([MB, MB]);
	});

	it('normale Archive gehen weiter durch', () => {
		const inhalt = Buffer.from('<x>Beispiel GmbH</x>'.repeat(100));
		const [d] = leseZip(zipMit(inhalt));
		expect(d.inhalt().equals(inhalt)).toBe(true);
		expect(() => pruefeOfficeDatei(zipMit(inhalt))).not.toThrow();
	});

	it('XLSX wird vor der Bibliothek geprüft', async () => {
		await expect(
			leseExcel(zipMit(Buffer.alloc(20 * MB), undefined, 'xl/sheet1.xml'))
		).rejects.toThrow(/ungewöhnlich stark komprimiert/);
		expect(OFFICE_GRENZEN.gesamt).toBeLessThan(ZIP_GRENZEN.gesamt);
	});

	it('pdf.js läuft für fremde PDFs ohne eval und ohne Systemschriften', () => {
		expect(PDFJS_SICHER).toMatchObject({
			isEvalSupported: false,
			disableFontFace: true,
			useSystemFonts: false
		});
	});
});
