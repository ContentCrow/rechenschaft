import { deflateRawSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { leseCsv, schreibeCsv } from './csv';
import { crc32, erzeugeZip } from './zip';
import { leseZip } from './zipLesen';

it('CSV: Rundreise mit NULL, Leertext, Semikolon, Zeilenumbruch und Anführungszeichen', () => {
	const zeilen = [
		[1, null, '', 'a;b', 'Zeile 1\nZeile 2', 'sagt "Hallo"', ' Rand '],
		[2, 'x', 'ü€', '0', '-3', '{"a":[1,2]}', null]
	];
	const kopf = ['id', 'n', 'leer', 'semi', 'umbruch', 'quote', 'rand'];
	const r = leseCsv(schreibeCsv(kopf, zeilen));
	expect(r.kopf).toEqual(kopf);
	expect(r.zeilen).toEqual(zeilen.map((z) => z.map((v) => (v === null ? null : String(v)))));
});

it('ZIP: liest eigene (store) und fremde (deflate) Archive', () => {
	const eigen = leseZip(erzeugeZip([{ name: 'ä/b.txt', inhalt: Buffer.from('Hallo') }]));
	expect(eigen.map((d) => [d.name, d.inhalt().toString()])).toEqual([['ä/b.txt', 'Hallo']]);

	// Handgebautes Deflate-Archiv (wie es z. B. der Windows-Explorer erzeugt)
	const inhalt = Buffer.from('x'.repeat(1000));
	const gepackt = deflateRawSync(inhalt);
	const name = Buffer.from('a.txt');
	const lokal = Buffer.alloc(30);
	lokal.writeUInt32LE(0x04034b50, 0);
	lokal.writeUInt16LE(8, 8);
	lokal.writeUInt32LE(crc32(inhalt), 14);
	lokal.writeUInt32LE(gepackt.length, 18);
	lokal.writeUInt32LE(inhalt.length, 22);
	lokal.writeUInt16LE(name.length, 26);
	const zentral = Buffer.alloc(46);
	zentral.writeUInt32LE(0x02014b50, 0);
	zentral.writeUInt16LE(8, 10);
	zentral.writeUInt32LE(crc32(inhalt), 16);
	zentral.writeUInt32LE(gepackt.length, 20);
	zentral.writeUInt32LE(inhalt.length, 24);
	zentral.writeUInt16LE(name.length, 28);
	const ende = Buffer.alloc(22);
	ende.writeUInt32LE(0x06054b50, 0);
	ende.writeUInt16LE(1, 8);
	ende.writeUInt16LE(1, 10);
	ende.writeUInt32LE(46 + name.length, 12);
	ende.writeUInt32LE(30 + name.length + gepackt.length, 16);
	const zip = Buffer.concat([lokal, name, gepackt, zentral, name, ende]);
	const [d] = leseZip(zip);
	expect(d.inhalt().equals(inhalt)).toBe(true);
	// Beschädigung wird erkannt
	zip[30 + name.length + 2] ^= 0xff;
	expect(() => leseZip(zip)[0].inhalt()).toThrow();
});
