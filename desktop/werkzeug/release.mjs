// Stellt die Dateien eines Releases zusammen (läuft im Release-Workflow, lokal zum Ausprobieren).
// Aufruf: node desktop/werkzeug/release.mjs <Tag> <Ordner mit den Build-Artefakten> <Zielordner>
//
// - Tag, package.json und desktop/package.json müssen dieselbe Version tragen
// - Installer, Blockmaps und Update-Dateien aus allen Build-Jobs in einen Ordner
// - latest-mac.yml der beiden Mac-Builds (x64, arm64) zu einer Datei zusammenführen
// - SHA256SUMS und Versionshinweise (Abschnitt der Version aus CHANGELOG.md)
import { createHash } from 'node:crypto';
import {
	copyFileSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { basename, join, resolve } from 'node:path';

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
const RELEASE_DATEI = /\.(exe|dmg|AppImage|deb|blockmap)$|^latest(-mac|-linux)?\.yml$/;
const alle = (ordner) =>
	readdirSync(ordner).flatMap((n) => {
		const p = join(ordner, n);
		return statSync(p).isDirectory() ? alle(p) : [p];
	});
const gefunden = alle(quelle).filter((p) => RELEASE_DATEI.test(basename(p)));
mkdirSync(ziel, { recursive: true });

const macYml = [];
for (const p of gefunden) {
	const name = basename(p);
	if (name === 'latest-mac.yml') {
		macYml.push(readFileSync(p, 'utf8'));
		continue;
	}
	if (gefunden.some((q) => q !== p && basename(q) === name)) abbruch(`${name} kommt doppelt vor.`);
	copyFileSync(p, join(ziel, name));
}
if (macYml.length) writeFileSync(join(ziel, 'latest-mac.yml'), fuehreMacYmlZusammen(macYml));

// Erwartet: je ein Installer für Windows, Linux (AppImage, deb) und beide Mac-Architekturen
const namen = readdirSync(ziel);
const erwartet = [
	/-windows-x64-setup\.exe$/,
	/-linux-(x86_64|x64)\.AppImage$/,
	/_(amd64|x64)\.deb$/,
	/-macos-x64\.dmg$/,
	/-macos-arm64\.dmg$/
];
for (const muster of erwartet) {
	if (!namen.some((n) => muster.test(n) && n.includes(version)))
		abbruch(`Kein Paket für ${muster}.`);
}

// 3. Prüfsummen
const summen = namen
	.filter((n) => !n.endsWith('.blockmap') && !n.endsWith('.yml'))
	.sort()
	.map(
		(n) =>
			`${createHash('sha256')
				.update(readFileSync(join(ziel, n)))
				.digest('hex')}  ${n}`
	);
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

console.log(`Release ${tag}: ${namen.length + 1} Dateien in ${ziel}`);
for (const z of summen) console.log(`  ${z}`);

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
