/**
 * Schreibt app/THIRD-PARTY-NOTICES.txt: Lizenzhinweise aller Fremdpakete, die im Installationspaket
 * landen (läuft in vorbereiten.mjs, nach dem Kopieren von build/ nach app/).
 *
 * Erfasst werden
 * - Pakete, die Vite in build/ eingebündelt hat (aus den Sourcemaps; der Client baut sie versteckt,
 *   ohne Verweis im Code). Darunter Svelte, SvelteKit und Drizzle, die im Hauptprojekt nur als
 *   Entwicklungs-Abhängigkeiten stehen und deshalb in `npm run lizenzen` fehlen,
 * - die Laufzeit-Abhängigkeiten der Desktop-App (desktop/node_modules, ohne Entwicklung).
 * Electron, Chromium und restic bringen eigene Lizenzdateien mit (siehe Kopf der Datei).
 *
 * Jede Lizenz muss auf der Positivliste aus `npm run lizenzen` (package.json) stehen, sonst bricht
 * der Paketbau ab. Die Client-Sourcemaps werden danach aus app/ entfernt.
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';

const DESKTOP = import.meta.dirname;
const WURZEL = resolve(DESKTOP, '..');
const APP = join(DESKTOP, 'app');
const EIGENE = new Set(['rechenschaft', 'rechenschaft-desktop']);
/** Im Client ohne JavaScript-Sourcemap: Schriften und CSS (Tailwind-Grundstile, Formular-Plugin) */
const OHNE_KARTE = ['@fontsource/open-sans', 'tailwindcss', '@tailwindcss/forms'];
/** Pakete, die electron-builder nicht einpackt (`!node_modules/<name>/**` in build.files) */
const NICHT_EINGEPACKT = JSON.parse(readFileSync(join(DESKTOP, 'package.json'), 'utf8'))
	.build.files.map((f) => /^!node_modules\/((?:@[^/]+\/)?[^/*]+)\/\*\*$/.exec(f)?.[1])
	.filter(Boolean);
/** `@scope` schließt alle Pakete des Scopes aus, sonst genau das Paket */
const eingepackt = (name) => !NICHT_EINGEPACKT.some((n) => name === n || name.startsWith(`${n}/`));

/** Positivliste: dieselbe wie in `npm run lizenzen` */
function positivliste() {
	const skript = JSON.parse(readFileSync(join(WURZEL, 'package.json'), 'utf8')).scripts.lizenzen;
	const liste = /--onlyAllow "([^"]+)"/.exec(skript)?.[1];
	if (!liste) throw new Error('Positivliste in „npm run lizenzen“ nicht gefunden.');
	return new Set(liste.split(';').map((l) => l.trim()));
}

/** SPDX-Ausdruck erlaubt? „A OR B“: eine Wahl genügt, „A AND B“: alle müssen erlaubt sein. */
function erlaubt(ausdruck, liste) {
	if (liste.has(ausdruck)) return true;
	const ohneKlammern = ausdruck.replace(/^\((.*)\)$/, '$1');
	return ohneKlammern.split(/\s+OR\s+/).some((wahl) =>
		wahl
			.replace(/[()]/g, '')
			.split(/\s+AND\s+/)
			.every((l) => liste.has(l.trim()))
	);
}

const dateien = (ordner) =>
	readdirSync(ordner).flatMap((n) => {
		const p = join(ordner, n);
		return statSync(p).isDirectory() ? dateien(p) : [p];
	});

/** Paketordner zu einer Datei unter node_modules (der letzte node_modules-Abschnitt zählt) */
function paketOrdner(datei) {
	const teile = datei.split(sep);
	const i = teile.lastIndexOf('node_modules');
	if (i < 0 || i + 1 >= teile.length) return null;
	const laenge = teile[i + 1].startsWith('@') ? 2 : 1;
	return teile.slice(0, i + 1 + laenge).join(sep);
}

// 1. Eingebündelte Pakete aus den Sourcemaps
const ordner = new Set();
const karten = dateien(join(APP, 'build')).filter((d) => d.endsWith('.map'));
if (!karten.some((k) => k.includes(`${sep}client${sep}`)))
	throw new Error('Keine Client-Sourcemaps in app/build – build.sourcemap in vite.config.ts?');
for (const karte of karten) {
	const { sources = [], sourceRoot = '' } = JSON.parse(readFileSync(karte, 'utf8'));
	for (const quelle of sources) {
		if (!quelle.includes('node_modules')) continue;
		// Pfade in den Karten beziehen sich auf den Ort im Hauptordner (build/…), nicht auf app/
		const original = join(WURZEL, 'build', karte.slice(join(APP, 'build').length + 1));
		const p = paketOrdner(resolve(dirname(original), sourceRoot, quelle));
		if (p && existsSync(join(p, 'package.json'))) ordner.add(p);
	}
}
for (const name of OHNE_KARTE) ordner.add(join(WURZEL, 'node_modules', ...name.split('/')));
const eingebuendelt = ordner.size;

// 2. Laufzeit-Abhängigkeiten der Desktop-App
const laufzeit = execSync('npm ls --omit=dev --all --parseable', { cwd: DESKTOP, encoding: 'utf8' })
	.split(/\r?\n/)
	.filter((z) => z && z !== DESKTOP);
for (const p of laufzeit) ordner.add(p);

// 3. Angaben je Paket
const liste = positivliste();
const LIZENZDATEI = /^(licen[cs]e|copying|notice)(\.|-|$)/i;
const pakete = new Map();
const unerlaubt = [];
for (const p of ordner) {
	const pj = JSON.parse(readFileSync(join(p, 'package.json'), 'utf8'));
	if (!pj.name || EIGENE.has(pj.name) || !eingepackt(pj.name)) continue;
	const schluessel = `${pj.name}@${pj.version}`;
	if (pakete.has(schluessel)) continue;
	const lizenz =
		typeof pj.license === 'string'
			? pj.license
			: (pj.license?.type ?? pj.licenses?.map((l) => l.type ?? l).join(' OR ') ?? 'UNBEKANNT');
	if (!erlaubt(lizenz, liste)) unerlaubt.push(`${schluessel} (${lizenz})`);
	const texte = readdirSync(p)
		.filter((n) => LIZENZDATEI.test(n) && statSync(join(p, n)).isFile())
		.sort()
		.map((n) => readFileSync(join(p, n), 'utf8').replace(/\r\n/g, '\n').trim());
	const repo = typeof pj.repository === 'string' ? pj.repository : pj.repository?.url;
	pakete.set(schluessel, { name: pj.name, version: pj.version, lizenz, repo, texte });
}
if (unerlaubt.length) {
	console.error(`Lizenz nicht auf der Positivliste:\n  ${unerlaubt.join('\n  ')}`);
	process.exit(1);
}

// 4. Datei schreiben
const sortiert = [...pakete.values()].sort((a, b) => a.name.localeCompare(b.name));
/** Ohne Lizenzdatei im Paket: auf den Wortlaut bei einem Paket mit derselben Lizenz verweisen */
function ohneText(p) {
	const vorbild = sortiert.find((q) => q.lizenz === p.lizenz && q.texte.length === 1);
	return vorbild
		? `(Kein Lizenztext im Paket. Es gilt die Lizenz ${p.lizenz}, Wortlaut siehe ${vorbild.name}.)`
		: `(Kein Lizenztext im Paket. Es gilt die Lizenz ${p.lizenz}, siehe https://spdx.org/licenses/${p.lizenz}.html)`;
}
const trenner = '='.repeat(78);
const text = [
	'Rechenschaft – Hinweise zu Drittsoftware / Third-party notices',
	'',
	'Rechenschaft steht unter der Mozilla Public License 2.0 (https://github.com/ContentCrow/rechenschaft).',
	'Das Programm enthält die folgende Open-Source-Software. Lizenzen von Electron und Chromium liegen',
	'im Programmordner (LICENSE.electron.txt, LICENSES.chromium.html), die von restic unter',
	'resources/lizenzen/restic-LICENSE.txt.',
	'',
	`${sortiert.length} Pakete:`,
	...sortiert.map((p) => `  ${p.name} ${p.version} (${p.lizenz})`),
	'',
	...sortiert.flatMap((p) => [
		trenner,
		`${p.name} ${p.version}`,
		`Lizenz: ${p.lizenz}`,
		...(p.repo ? [`Quelle: ${p.repo.replace(/^git\+/, '')}`] : []),
		trenner,
		'',
		p.texte.length ? p.texte.join('\n\n') : ohneText(p),
		''
	])
].join('\n');
writeFileSync(join(APP, 'THIRD-PARTY-NOTICES.txt'), text);

// Client-Sourcemaps nicht mit ausliefern
for (const k of karten) if (k.includes(`${sep}client${sep}`)) rmSync(k);
console.log(
	`THIRD-PARTY-NOTICES.txt: ${sortiert.length} Pakete (${eingebuendelt} eingebündelt, ${laufzeit.length} Laufzeit).`
);
