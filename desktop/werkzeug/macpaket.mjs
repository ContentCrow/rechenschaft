// Prüft das fertige Mac-Paket (DMG), so wie es ausgeliefert wird, und schreibt daneben ein Protokoll.
// Läuft auf dem Mac-Runner nach dem Paketbau. release.mjs nimmt ein DMG nur mit passendem Protokoll an:
// Ein vertauschtes, altes oder verändertes Paket fällt damit vor dem Herkunftsnachweis auf.
// Aufruf: node desktop/werkzeug/macpaket.mjs <macos-arm64 | macos-x64 | macos12-x64>
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	accessSync,
	constants,
	lstatSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import macos12 from '../paket-macos12.mjs';

const DESKTOP = resolve(import.meta.dirname, '..');
const liesJson = (/** @type {string} */ datei) =>
	JSON.parse(readFileSync(join(DESKTOP, datei), 'utf8'));
const { version, build, devDependencies } = liesJson('package.json');

/** Zusagen je Mac-Paket: Architektur, älteste macOS-Version, Electron-Version */
export const MAC_PAKETE = {
	'macos-arm64': { arch: 'arm64', macos: '13.0', electron: devDependencies.electron },
	'macos-x64': { arch: 'x64', macos: '13.0', electron: devDependencies.electron },
	'macos12-x64': { arch: 'x64', macos: '12.0', electron: macos12.electronVersion }
};
/** @param {string} name */
export const dmgName = (name) => `Rechenschaft-${version}-${name}.dmg`;

/** Zahlenweise vergleichen: 12.0 = 12.0.0, 10.7 < 10.13 @param {string} a @param {string} b */
export function vergleiche(a, b) {
	const [x, y] = [a, b].map((v) => v.split('.').map(Number));
	for (let i = 0; i < Math.max(x.length, y.length); i++)
		if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
	return 0;
}

const CPU = new Map([
	[0x01000007, 'x64'],
	[0x0100000c, 'arm64']
]);
/**
 * Architekturen und älteste macOS-Version einer Mach-O-Datei, bei Universal-Dateien je Teil.
 * Keine Mach-O-Datei: null.
 * @param {Buffer} b @returns {{ arch: string, ab: string | null }[] | null}
 */
export function liesMachO(b) {
	if (b.length < 32) return null;
	const kennung = b.readUInt32BE(0);
	// Universal (fat, fat64). 0xcafebabe tragen auch Java-Klassen, dort steht statt der Anzahl die Version
	if ((kennung === 0xcafebabe && b.readUInt32BE(4) < 20) || kennung === 0xcafebabf) {
		const breit = kennung === 0xcafebabf;
		return Array.from({ length: b.readUInt32BE(4) }, (_, i) => {
			const o = 8 + i * (breit ? 32 : 20);
			const start = breit ? Number(b.readBigUInt64BE(o + 8)) : b.readUInt32BE(o + 8);
			return liesMachO(b.subarray(start))?.[0] ?? { arch: 'unbekannt', ab: null };
		});
	}
	if (b.readUInt32LE(0) !== 0xfeedfacf) return null; // nur 64 Bit, little endian
	const zahl = (/** @type {number} */ n) =>
		[n >>> 16, (n >>> 8) & 255, n & 255].join('.').replace(/^(\d+\.\d+)\.0$/, '$1');
	let ab = null;
	for (let i = 0, o = 32; i < b.readUInt32LE(16) && o + 16 <= b.length; i++) {
		const befehl = b.readUInt32LE(o);
		// LC_BUILD_VERSION (Plattform 1 = macOS) oder das ältere LC_VERSION_MIN_MACOSX
		if (befehl === 0x32 && b.readUInt32LE(o + 8) === 1) ab = zahl(b.readUInt32LE(o + 12));
		if (befehl === 0x24) ab = zahl(b.readUInt32LE(o + 8));
		o += b.readUInt32LE(o + 4) || b.length;
	}
	return [{ arch: CPU.get(b.readUInt32LE(4)) ?? 'unbekannt', ab }];
}

/**
 * Prüft die nativen Teile eines Programmordners gegen die Zusage. Liefert die Verstöße.
 * @param {string} app Pfad zu Rechenschaft.app @param {{ arch: string, macos: string }} soll
 */
export function pruefeProgrammteile(app, soll) {
	const inhalt = join(app, 'Contents');
	const pflicht = [
		'MacOS/Rechenschaft',
		'Frameworks/Electron Framework.framework/Versions/A/Electron Framework',
		`Resources/app.asar.unpacked/node_modules/better-sqlite3/prebuilds/darwin-${soll.arch}.node`,
		'Resources/restic/restic'
	];
	/** @type {string[]} */
	const fehler = [];
	const gefunden = new Set();
	const pruefe = (/** @type {string} */ ordner) => {
		for (const n of readdirSync(ordner)) {
			const p = join(ordner, n);
			const s = lstatSync(p);
			if (s.isDirectory()) pruefe(p);
			if (!s.isFile()) continue; // Verweise (Versions/Current) zeigen auf dieselben Dateien
			const teile = liesMachO(readFileSync(p));
			if (!teile) continue;
			const name = relative(inhalt, p).replaceAll('\\', '/');
			gefunden.add(name);
			if (!teile.some((t) => t.arch === soll.arch))
				fehler.push(`${name}: ${teile.map((t) => t.arch).join(', ')} statt ${soll.arch}`);
			for (const t of teile)
				if (!t.ab || vergleiche(t.ab, soll.macos) > 0)
					fehler.push(`${name}: verlangt macOS ${t.ab ?? 'unbekannt'}, zugesagt ${soll.macos}`);
		}
	};
	pruefe(inhalt);
	for (const p of pflicht) if (!gefunden.has(p)) fehler.push(`${p}: fehlt oder ist kein Programm`);
	return { fehler, anzahl: gefunden.size };
}

function pruefeDmg(/** @type {keyof typeof MAC_PAKETE} */ name) {
	const soll = MAC_PAKETE[name];
	const dmg = join(DESKTOP, 'paket', dmgName(name));
	const rufe = (/** @type {string} */ befehl, /** @type {string[]} */ args) =>
		execFileSync(befehl, args, { encoding: 'utf8' });
	const plist = (/** @type {string} */ datei, /** @type {string} */ feld) =>
		rufe('/usr/libexec/PlistBuddy', ['-c', `Print :${feld}`, datei]).trim();
	/** @type {string[]} */
	const fehler = [];
	const gleich = (
		/** @type {string} */ was,
		/** @type {string} */ ist,
		/** @type {string} */ erwartet
	) => {
		console.log(`${was}: ${ist}`);
		if (ist !== erwartet) fehler.push(`${was}: ${ist}, erwartet ${erwartet}`);
	};

	const ort = mkdtempSync(join(tmpdir(), 'macpaket-'));
	rufe('hdiutil', ['attach', dmg, '-readonly', '-nobrowse', '-mountpoint', ort]);
	try {
		const app = join(ort, 'Rechenschaft.app');
		const info = join(app, 'Contents/Info.plist');
		rufe('codesign', ['--verify', '--deep', '--strict', app]);
		gleich('Kennung', plist(info, 'CFBundleIdentifier'), build.appId);
		gleich('Version', plist(info, 'CFBundleShortVersionString'), version);
		const ab = plist(info, 'LSMinimumSystemVersion');
		gleich('Ab macOS', vergleiche(ab, soll.macos) ? ab : soll.macos, soll.macos);
		const framework = 'Contents/Frameworks/Electron Framework.framework/Versions/A';
		gleich(
			'Electron',
			plist(join(app, framework, 'Resources/Info.plist'), 'CFBundleVersion'),
			soll.electron
		);
		const teile = pruefeProgrammteile(app, soll);
		console.log(`Native Programmteile geprüft: ${teile.anzahl}`);
		fehler.push(...teile.fehler);
		// Läuft das mitgelieferte restic? (Der Runner hat die Architektur des Pakets)
		const restic = join(app, 'Contents/Resources/restic/restic');
		accessSync(restic, constants.X_OK);
		const resticSoll = `restic ${liesJson('restic.json').version}`;
		const meldung = rufe(restic, ['version']).trim();
		if (!meldung.startsWith(`${resticSoll} `)) fehler.push(`${meldung}, erwartet ${resticSoll}`);
	} finally {
		rufe('hdiutil', ['detach', ort, '-force']);
		rmSync(ort, { recursive: true, force: true });
	}
	if (fehler.length) {
		console.error(`${dmgName(name)} hält die Zusagen nicht ein:\n  ${fehler.join('\n  ')}`);
		process.exit(1);
	}
	const inhalt = readFileSync(dmg);
	writeFileSync(
		`${dmg}.pruefung.json`,
		JSON.stringify(
			{
				paket: name,
				version,
				...soll,
				groesse: inhalt.length,
				sha512: createHash('sha512').update(inhalt).digest('base64')
			},
			null,
			'\t'
		)
	);
	console.log(`${dmgName(name)}: geprüft.`);
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
	const name = process.argv[2];
	if (!Object.hasOwn(MAC_PAKETE, name ?? '')) {
		console.error(`Aufruf: node macpaket.mjs <${Object.keys(MAC_PAKETE).join(' | ')}>`);
		process.exit(2);
	}
	pruefeDmg(/** @type {keyof typeof MAC_PAKETE} */ (name));
}
