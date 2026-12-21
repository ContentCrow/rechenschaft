// Stellt die Dateien eines Releases zusammen (läuft im Release-Workflow, lokal zum Ausprobieren).
// Aufruf: node desktop/werkzeug/release.mjs <Tag> <Ordner mit den Build-Artefakten> <Zielordner>
//
// - Tag, package.json und desktop/package.json müssen dieselbe Version tragen
// - Genau die erwarteten Installer, Blockmaps und Update-Dateien aus allen Build-Jobs, sonst Abbruch
// - Dateiformat und Architektur der Pakete, Größe und SHA-512 gegen die Update-Dateien
// - Mac-Pakete zusätzlich gegen das Protokoll ihres Build-Jobs (macpaket.mjs)
// - latest-mac.yml der beiden Mac-Builds (x64, arm64) zu einer Datei zusammenführen, dazu der Name des
//   Pakets für macOS 12 (Feld `macos12`, wertet desktop/aktualisierung.mjs aus)
// - SHA256SUMS und Versionshinweise (Abschnitt der Version aus CHANGELOG.md)
import { createHash } from 'node:crypto';
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { dmgName, MAC_PAKETE } from './macpaket.mjs';

const [tag, quelle, ziel] = process.argv.slice(2);
if (!tag || !quelle || !ziel) {
	console.error('Aufruf: node release.mjs <Tag> <Artefakt-Ordner> <Zielordner>');
	process.exit(2);
}
const WURZEL = resolve(import.meta.dirname, '../..');
const abbruch = (text) => {
	console.error(`Fehler: ${text}`);
	process.exit(1);
};

// 1. Version
const version = tag.replace(/^v/, '');
const lies = (datei) => JSON.parse(readFileSync(join(WURZEL, datei), 'utf8')).version;
for (const datei of ['package.json', 'desktop/package.json']) {
	if (lies(datei) !== version) abbruch(`${datei} hat Version ${lies(datei)}, der Tag ${tag}.`);
}

// 2. Dateien einsammeln (jeder Build-Job liegt in einem eigenen Unterordner)
// Erwartet wird genau diese Liste: fehlt etwas oder liegt etwas anderes dabei, bricht der Lauf ab.
const PAKETE = {
	[`Rechenschaft-${version}-windows-x64-setup.exe`]: { yml: 'latest.yml', format: 'exe' },
	[`Rechenschaft-${version}-linux-x86_64.AppImage`]: {
		yml: 'latest-linux.yml',
		format: 'appimage-x64'
	},
	[`rechenschaft_${version}_amd64.deb`]: { yml: 'latest-linux.yml', format: 'deb-amd64' },
	[`Rechenschaft-${version}-macos-arm64.dmg`]: { yml: 'latest-mac.yml', format: 'dmg' },
	[`Rechenschaft-${version}-macos-x64.dmg`]: { yml: 'latest-mac.yml', format: 'dmg' },
	// Bewusst in keiner Update-Datei: Dort steht je Architektur genau ein Mac-Paket (ADR 0013)
	[`Rechenschaft-${version}-macos12-x64.dmg`]: { yml: null, format: 'dmg' }
};
const BLOCKMAPS = Object.entries(PAKETE)
	.filter(([n, { yml }]) => yml && /\.(exe|dmg)$/.test(n))
	.map(([n]) => `${n}.blockmap`);
/** Protokoll je DMG aus demselben Build-Job, wird nicht veröffentlicht */
const PROTOKOLLE = Object.keys(MAC_PAKETE).map((n) => `${dmgName(n)}.pruefung.json`);
const YML = { 'latest.yml': 1, 'latest-linux.yml': 1, 'latest-mac.yml': 2 };

const RELEASE_DATEI = /\.(exe|dmg|AppImage|deb|blockmap|yml|pruefung\.json)$/;
const alle = (ordner) =>
	readdirSync(ordner).flatMap((n) => {
		const p = join(ordner, n);
		return statSync(p).isDirectory() ? alle(p) : [p];
	});
const gefunden = alle(quelle).filter((p) => RELEASE_DATEI.test(basename(p)));
for (const [name, anzahl] of [
	...[...Object.keys(PAKETE), ...BLOCKMAPS, ...PROTOKOLLE].map((n) => [n, 1]),
	...Object.entries(YML)
]) {
	const n = gefunden.filter((p) => basename(p) === name).length;
	if (n !== anzahl) abbruch(`${name}: ${anzahl} erwartet, ${n} gefunden.`);
}
const unbekannt = gefunden
	.map((p) => basename(p))
	.filter((n) => !(n in PAKETE) && ![...BLOCKMAPS, ...PROTOKOLLE].includes(n) && !(n in YML));
if (unbekannt.length) abbruch(`Unerwartete Dateien: ${unbekannt.join(', ')}`);

// Das Ziel muss leer sein, sonst zählten Reste eines früheren Laufs mit
if (existsSync(ziel) && readdirSync(ziel).length) abbruch(`Der Zielordner ${ziel} ist nicht leer.`);
mkdirSync(ziel, { recursive: true });
for (const p of gefunden)
	if (basename(p) !== 'latest-mac.yml' && !PROTOKOLLE.includes(basename(p)))
		copyFileSync(p, join(ziel, basename(p)));
writeFileSync(
	join(ziel, 'latest-mac.yml'),
	fuehreMacYmlZusammen(
		gefunden.filter((p) => basename(p) === 'latest-mac.yml').map((p) => readFileSync(p, 'utf8'))
	) + `macos12: ${dmgName('macos12-x64')}\n`
);

// Update-Dateien: Version, und je Paket Größe und SHA-512 aus den tatsächlichen Bytes
const angaben = Object.fromEntries(
	Object.keys(YML).map((n) => [n, leseYml(readFileSync(join(ziel, n), 'utf8'))])
);
for (const [n, y] of Object.entries(angaben))
	if (y.version !== version) abbruch(`${n} nennt Version ${y.version}, erwartet ${version}.`);

// 3. Pakete prüfen, Prüfsummen schreiben
const summen = [];
for (const [name, { yml, format }] of Object.entries(PAKETE).sort(([x], [y]) => (x < y ? -1 : 1))) {
	const inhalt = readFileSync(join(ziel, name));
	if (dateiformat(inhalt) !== format)
		abbruch(
			`${name} ist kein gültiges Paket (${format} erwartet, ${dateiformat(inhalt)} gelesen).`
		);
	if (yml) {
		const eintrag = angaben[yml].dateien.filter((d) => d.url === name);
		if (eintrag.length !== 1) abbruch(`${name} steht ${eintrag.length}-mal in ${yml}.`);
		if (eintrag[0].size !== inhalt.length)
			abbruch(`${name}: ${inhalt.length} Byte, ${yml} nennt ${eintrag[0].size}.`);
		if (eintrag[0].sha512 !== createHash('sha512').update(inhalt).digest('base64'))
			abbruch(`${name}: SHA-512 stimmt nicht mit ${yml} überein.`);
	}
	summen.push(`${createHash('sha256').update(inhalt).digest('hex')}  ${name}`);
}
// Mac-Pakete: genau die Bytes, die der zuständige Job geprüft hat, mit den zugesagten Eigenschaften
for (const [name, soll] of Object.entries(MAC_PAKETE)) {
	const datei = dmgName(name);
	const p = JSON.parse(
		readFileSync(
			gefunden.find((g) => basename(g) === `${datei}.pruefung.json`),
			'utf8'
		)
	);
	for (const [feld, wert] of Object.entries({ paket: name, version, ...soll }))
		if (p[feld] !== wert)
			abbruch(`${datei}: Protokoll nennt ${feld} ${p[feld]}, erwartet ${wert}.`);
	const inhalt = readFileSync(join(ziel, datei));
	if (
		p.groesse !== inhalt.length ||
		p.sha512 !== createHash('sha512').update(inhalt).digest('base64')
	)
		abbruch(`${datei} ist nicht die Datei, die der Build-Job geprüft hat.`);
}
for (const [n, y] of Object.entries(angaben))
	for (const d of y.dateien)
		if (PAKETE[d.url]?.yml !== n) abbruch(`${n} verweist auf eine fremde Datei: ${d.url}`);
writeFileSync(join(ziel, 'SHA256SUMS'), summen.join('\n') + '\n');

// 4. Versionshinweise
const changelog = readFileSync(join(WURZEL, 'CHANGELOG.md'), 'utf8').replace(/\r\n/g, '\n');
const kopf = new RegExp(`^## ${version.replace(/[.]/g, '\\.')}\\b.*$`, 'm');
const start = changelog.search(kopf);
if (start < 0) abbruch(`CHANGELOG.md hat keinen Abschnitt „## ${version}“.`);
const rest = changelog.slice(start).split('\n').slice(1).join('\n');
const abschnitt = rest.split(/^## /m)[0].trim();
const installation = readFileSync(join(import.meta.dirname, 'release-installation.md'), 'utf8')
	.replace(/\r\n/g, '\n')
	.replaceAll('{version}', version);
writeFileSync(join(ziel, '..', 'versionshinweise.md'), `${abschnitt}\n\n${installation.trim()}\n`);

console.log(`Release ${tag}: ${readdirSync(ziel).length} Dateien in ${ziel}`);
for (const z of summen) console.log(`  ${z}`);

/**
 * Format am Inhalt erkennen, nicht am Namen: Ein leerer oder vertauschter Platzhalter fällt auf.
 * Den Inhalt der DMGs prüft der Build-Job (macpaket.mjs).
 * @param {Buffer} b
 */
function dateiformat(b) {
	if (b.subarray(0, 2).toString('latin1') === 'MZ') {
		// NSIS-Installer sind selbst immer 32 Bit; die Architektur der App prüft der Paketbau
		const pe = b.length > 0x40 ? b.readUInt32LE(0x3c) : 0;
		return pe && b.subarray(pe, pe + 4).toString('latin1') === 'PE\0\0' ? 'exe' : 'MZ ohne PE';
	}
	if (
		b.subarray(0, 4).toString('latin1') === '\x7fELF' &&
		b.subarray(8, 11).toString('latin1') === 'AI\x02'
	)
		return b.readUInt16LE(18) === 0x3e ? 'appimage-x64' : 'AppImage, andere Architektur';
	if (b.subarray(0, 8).toString('latin1') === '!<arch>\n')
		return b.subarray(8, 21).toString('latin1') === 'debian-binary' ? 'deb-amd64' : 'ar-Archiv';
	if (b.length > 512 && b.subarray(-512, -508).toString('latin1') === 'koly') return 'dmg';
	return 'unbekannt';
}

/** Liest Version und Dateiliste einer Update-Datei (flaches Format von electron-builder) */
function leseYml(text) {
	const dateien = [];
	let version = '';
	for (const z of text.replace(/\r\n/g, '\n').split('\n')) {
		const [, liste, name, wert] = /^(\s*(?:- )?)(\w+): (.*)$/.exec(z) ?? [];
		if (!name) continue;
		const klar = wert.replace(/^(['"])(.*)\1$/, '$2');
		if (liste === '' && name === 'version') version = klar;
		else if (liste.includes('-') && name === 'url')
			dateien.push({ url: klar, sha512: '', size: 0 });
		else if (liste && name === 'sha512') dateien.at(-1).sha512 = klar;
		else if (liste && name === 'size') dateien.at(-1).size = Number(klar);
	}
	return { version, dateien };
}

/**
 * Führt die latest-mac.yml der Builds zusammen: gemeinsame Kopfdaten aus der ersten Datei,
 * die Liste `files` aus allen. electron-updater wählt daraus die Datei der eigenen Architektur.
 * Das Format ist flach genug für eine Zeilenverarbeitung (kein YAML-Paket im Release-Job).
 * @param {string[]} texte
 */
function fuehreMacYmlZusammen(texte) {
	const zerlege = (text) => {
		const zeilen = text.replace(/\r\n/g, '\n').trimEnd().split('\n');
		const i = zeilen.indexOf('files:');
		if (i < 0) abbruch('latest-mac.yml ohne „files:“.');
		let j = i + 1;
		while (j < zeilen.length && zeilen[j].startsWith(' ')) j++;
		return {
			vorher: zeilen.slice(0, i),
			dateien: zeilen.slice(i + 1, j),
			nachher: zeilen.slice(j)
		};
	};
	const teile = texte.map(zerlege);
	const versionen = new Set(teile.map((t) => t.vorher.find((z) => z.startsWith('version:'))));
	if (versionen.size !== 1) abbruch('Die Mac-Builds tragen verschiedene Versionen.');
	const [erstes] = teile;
	return (
		[...erstes.vorher, 'files:', ...teile.flatMap((t) => t.dateien), ...erstes.nachher].join('\n') +
		'\n'
	);
}
