import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MAC_PAKETE } from '../../../desktop/werkzeug/macpaket.mjs';

/** desktop/werkzeug/release.mjs darf nur vollständige, zueinander passende Pakete annehmen. */
const V = JSON.parse(readFileSync('package.json', 'utf8')).version as string;
const N = {
	exe: `Rechenschaft-${V}-windows-x64-setup.exe`,
	appimage: `Rechenschaft-${V}-linux-x86_64.AppImage`,
	deb: `rechenschaft_${V}_amd64.deb`,
	arm: `Rechenschaft-${V}-macos-arm64.dmg`,
	intel: `Rechenschaft-${V}-macos-x64.dmg`,
	macos12: `Rechenschaft-${V}-macos12-x64.dmg`
};
const paket = (art: 'exe' | 'appimage' | 'deb' | 'dmg', zusatz: string) => {
	const b = Buffer.alloc(2048);
	if (art === 'exe') {
		b.write('MZ', 0);
		b.writeUInt32LE(0x80, 0x3c);
		b.write('PE\0\0', 0x80, 'latin1');
	} else if (art === 'appimage') {
		b.write('\x7fELF', 0, 'latin1');
		b.write('AI\x02', 8, 'latin1');
		b.writeUInt16LE(0x3e, 18);
	} else if (art === 'deb') b.write('!<arch>\ndebian-binary   ', 0);
	else b.write('koly', 2048 - 512);
	b.write(zusatz, 1024);
	return b;
};
const yml = (dateien: [string, Buffer][], version = V) =>
	[
		`version: ${version}`,
		'files:',
		...dateien.flatMap(([n, b]) => [
			`  - url: ${n}`,
			`    sha512: ${createHash('sha512').update(b).digest('base64')}`,
			`    size: ${b.length}`
		]),
		`path: ${dateien[0][0]}`,
		"releaseDate: '2026-12-20T00:00:00.000Z'",
		''
	].join('\n');

/** Protokoll, das macpaket.mjs im Build-Job neben das DMG legt */
const protokoll = (paket: keyof typeof MAC_PAKETE, b: Buffer, abweichend = {}) =>
	JSON.stringify({
		paket,
		version: V,
		...MAC_PAKETE[paket],
		groesse: b.length,
		sha512: createHash('sha512').update(b).digest('base64'),
		...abweichend
	});

const ordner: string[] = [];
afterEach(() => ordner.splice(0).forEach((o) => rmSync(o, { recursive: true, force: true })));

function artefakte() {
	const exe = paket('exe', 'win');
	const app = paket('appimage', 'app');
	const deb = paket('deb', 'deb');
	const arm = paket('dmg', 'arm');
	const intel = paket('dmg', 'intel');
	const macos12 = paket('dmg', 'macos12');
	return new Map<string, Buffer | string>([
		[`w/${N.exe}`, exe],
		[`w/${N.exe}.blockmap`, 'x'],
		['w/latest.yml', yml([[N.exe, exe]])],
		[`l/${N.appimage}`, app],
		[`l/${N.deb}`, deb],
		[
			'l/latest-linux.yml',
			yml([
				[N.appimage, app],
				[N.deb, deb]
			])
		],
		[`a/${N.arm}`, arm],
		[`a/${N.arm}.blockmap`, 'x'],
		['a/latest-mac.yml', yml([[N.arm, arm]])],
		[`i/${N.intel}`, intel],
		[`i/${N.intel}.blockmap`, 'x'],
		['i/latest-mac.yml', yml([[N.intel, intel]])],
		[`m/${N.macos12}`, macos12],
		[`a/${N.arm}.pruefung.json`, protokoll('macos-arm64', arm)],
		[`i/${N.intel}.pruefung.json`, protokoll('macos-x64', intel)],
		[`m/${N.macos12}.pruefung.json`, protokoll('macos12-x64', macos12)]
	]);
}
function laufe(dateien: Map<string, Buffer | string>, altImZiel = false) {
	const basis = mkdtempSync(join(tmpdir(), 'release-'));
	ordner.push(basis);
	for (const [n, inhalt] of dateien) {
		mkdirSync(dirname(join(basis, 'quelle', n)), { recursive: true });
		writeFileSync(join(basis, 'quelle', n), inhalt);
	}
	const ziel = join(basis, 'release/dateien');
	if (altImZiel) {
		mkdirSync(ziel, { recursive: true });
		writeFileSync(join(ziel, 'alt.exe'), 'alt');
	}
	const r = spawnSync(
		process.execPath,
		['desktop/werkzeug/release.mjs', `v${V}`, join(basis, 'quelle'), ziel],
		{ encoding: 'utf8' }
	);
	return { code: r.status, text: r.stdout + r.stderr, ziel };
}

describe('Release zusammenstellen', () => {
	it('nimmt einen vollständigen Satz an und führt die Mac-Angaben zusammen', () => {
		const r = laufe(artefakte());
		expect(r.text).toContain('Release v');
		expect(r.code).toBe(0);
		expect(readdirSync(r.ziel)).toHaveLength(13);
		const mac = readFileSync(join(r.ziel, 'latest-mac.yml'), 'utf8');
		expect(mac).toContain(N.arm);
		expect(mac).toContain(N.intel);
		expect(mac).not.toContain(`url: ${N.macos12}`);
		expect(mac).toContain(`\nmacos12: ${N.macos12}\n`); // für den Hinweis in der App
		expect(readdirSync(r.ziel).filter((n) => n.includes('pruefung'))).toEqual([]);
		expect(readFileSync(join(r.ziel, 'SHA256SUMS'), 'utf8').trim().split('\n')).toHaveLength(6);
	});

	const faelle: [string, (d: Map<string, Buffer | string>) => void, RegExp][] = [
		['nur eine Mac-Architektur', (d) => d.delete(`i/${N.intel}`), /macos-x64\.dmg: 1 erwartet, 0/],
		[
			'Paket für macOS 12 fehlt',
			(d) => d.delete(`m/${N.macos12}`),
			/macos12-x64\.dmg: 1 erwartet, 0/
		],
		[
			'Paket für macOS 12 bringt eine Update-Datei mit',
			(d) => d.set('m/latest-mac.yml', yml([[N.macos12, paket('dmg', 'macos12')]])),
			/latest-mac\.yml: 2 erwartet, 3/
		],
		[
			'normales Intel-Paket unter dem Namen für macOS 12',
			(d) => d.set(`m/${N.macos12}`, paket('dmg', 'intel')),
			/macos12-x64\.dmg ist nicht die Datei, die der Build-Job geprüft hat/
		],
		[
			'normales Intel-Paket samt Protokoll umbenannt',
			(d) => {
				const intel = paket('dmg', 'intel');
				d.set(`m/${N.macos12}`, intel);
				d.set(`m/${N.macos12}.pruefung.json`, protokoll('macos-x64', intel));
			},
			/Protokoll nennt paket macos-x64/
		],
		[
			'Protokoll einer anderen Electron-Version',
			(d) =>
				d.set(
					`m/${N.macos12}.pruefung.json`,
					protokoll('macos12-x64', paket('dmg', 'macos12'), { electron: '45.0.0' })
				),
			/Protokoll nennt electron 45\.0\.0/
		],
		[
			'Mac-Paket ohne Protokoll',
			(d) => d.delete(`m/${N.macos12}.pruefung.json`),
			/pruefung\.json: 1 erwartet, 0/
		],
		[
			'fehlende Update-Datei',
			(d) => d.delete('l/latest-linux.yml'),
			/latest-linux\.yml: 1 erwartet/
		],
		['fehlende Blockmap', (d) => d.delete(`w/${N.exe}.blockmap`), /blockmap: 1 erwartet/],
		['Platzhalter statt Paket', (d) => d.set(`l/${N.deb}`, 'leer'), /kein gültiges Paket/],
		[
			'Paket passt nicht zur Update-Datei',
			(d) => d.set(`w/${N.exe}`, paket('exe', 'anderer Build')),
			/SHA-512 stimmt nicht/
		],
		[
			'Paket einer älteren Version',
			(d) => d.set('w/Rechenschaft-0.0.1-windows-x64-setup.exe', paket('exe', 'alt')),
			/Unerwartete Dateien/
		],
		[
			'Update-Datei mit anderer Version',
			(d) => d.set('w/latest.yml', yml([[N.exe, paket('exe', 'win')]], '9.9.9')),
			/nennt Version 9\.9\.9/
		]
	];
	it.each(faelle)('bricht ab: %s', (_name, aendere, meldung) => {
		const d = artefakte();
		aendere(d);
		const r = laufe(d);
		expect(r.text).toMatch(meldung);
		expect(r.code).toBe(1);
	});

	it('bricht ab, wenn im Ziel noch Dateien liegen', () => {
		const r = laufe(artefakte(), true);
		expect(r.text).toMatch(/nicht leer/);
		expect(r.code).toBe(1);
	});
});
