import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
	liesMachO,
	MAC_PAKETE,
	pruefeProgrammteile,
	vergleiche
} from '../../../desktop/werkzeug/macpaket.mjs';

/** Kleinste Mach-O-Datei mit einem Ladebefehl für die älteste macOS-Version */
function machO(arch: 'x64' | 'arm64', [haupt, neben]: [number, number], alt = false) {
	const b = Buffer.alloc(64);
	b.writeUInt32LE(0xfeedfacf, 0);
	b.writeUInt32LE(arch === 'x64' ? 0x01000007 : 0x0100000c, 4);
	b.writeUInt32LE(1, 16);
	b.writeUInt32LE(alt ? 0x24 : 0x32, 32);
	b.writeUInt32LE(24, 36);
	if (!alt) b.writeUInt32LE(1, 40);
	b.writeUInt32LE((haupt << 16) | (neben << 8), alt ? 40 : 44);
	return b;
}
function universal(...teile: Buffer[]) {
	const kopf = Buffer.alloc(64);
	kopf.writeUInt32BE(0xcafebabe, 0);
	kopf.writeUInt32BE(teile.length, 4);
	teile.forEach((_, i) => kopf.writeUInt32BE(64 + i * 64, 8 + i * 20 + 8));
	return Buffer.concat([kopf, ...teile]);
}

const ordner: string[] = [];
afterEach(() => ordner.splice(0).forEach((o) => rmSync(o, { recursive: true, force: true })));
const SQLITE = 'Resources/app.asar.unpacked/node_modules/better-sqlite3/prebuilds/darwin-x64.node';
const FRAMEWORK = 'Frameworks/Electron Framework.framework/Versions/A/Electron Framework';
function pruefe(aendere: (teile: Map<string, Buffer | string>) => void = () => {}) {
	const app = mkdtempSync(join(tmpdir(), 'macpaket-'));
	ordner.push(app);
	const teile = new Map<string, Buffer | string>([
		['MacOS/Rechenschaft', machO('x64', [12, 0])],
		[FRAMEWORK, machO('x64', [12, 0])],
		[SQLITE, machO('x64', [10, 7], true)],
		['Resources/restic/restic', machO('x64', [12, 0])],
		['Info.plist', '<plist/>']
	]);
	aendere(teile);
	for (const [n, inhalt] of teile) {
		mkdirSync(dirname(join(app, 'Contents', n)), { recursive: true });
		writeFileSync(join(app, 'Contents', n), inhalt);
	}
	return pruefeProgrammteile(app, MAC_PAKETE['macos12-x64']).fehler;
}

describe('Mac-Paket prüfen', () => {
	it('vergleicht Versionen zahlenweise', () => {
		expect(vergleiche('12.0', '12.0.0')).toBe(0);
		expect(vergleiche('10.7', '10.13')).toBeLessThan(0);
		expect(vergleiche('13.0', '12.7.6')).toBeGreaterThan(0);
	});

	it('liest alle Teile einer Universal-Datei', () => {
		expect(liesMachO(universal(machO('x64', [10, 13], true), machO('arm64', [13, 0])))).toEqual([
			{ arch: 'x64', ab: '10.13' },
			{ arch: 'arm64', ab: '13.0' }
		]);
		expect(liesMachO(Buffer.from('#!/bin/sh\n'.repeat(5)))).toBeNull();
	});

	it('nimmt ein passendes Paket an', () => expect(pruefe()).toEqual([]));

	it.each<[string, (t: Map<string, Buffer | string>) => void, RegExp]>([
		['SQLite fehlt', (t) => t.delete(SQLITE), /darwin-x64\.node: fehlt/],
		['SQLite nur für ARM', (t) => t.set(SQLITE, machO('arm64', [12, 0])), /arm64 statt x64/],
		['restic ist kein Programm', (t) => t.set('Resources/restic/restic', 'x'), /restic: fehlt/],
		[
			'Electron für macOS 13',
			(t) => t.set(FRAMEWORK, machO('x64', [13, 0])),
			/verlangt macOS 13\.0/
		],
		[
			'ein Teil einer Universal-Datei zu neu',
			(t) => t.set('x.dylib', universal(machO('x64', [12, 0]), machO('arm64', [14, 0]))),
			/x\.dylib: verlangt macOS 14\.0/
		]
	])('lehnt ab: %s', (_name, aendere, meldung) =>
		expect(pruefe(aendere).join('\n')).toMatch(meldung)
	);
});
