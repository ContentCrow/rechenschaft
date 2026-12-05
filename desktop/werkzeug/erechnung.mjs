// E-Rechnungs-Prüfung (Plan 4.6, S5): neu erzeugte E-Rechnungen aller Fallarten mit den offiziellen
// Prüfwerkzeugen prüfen.
//
// 1. Fallmatrix anlegen (src/lib/server/erechnungMatrix.spec.ts, erfundene Daten),
// 2. den gebauten Server (build/index.js) darauf starten und XML und PDF je Fall über die normalen
//    Endpunkte abrufen – also genau das, was die App ausgibt,
// 3. prüfen: XML mit dem KoSIT-Validator (XRechnung-Konfiguration) und Mustang, PDF mit Mustang
//    (PDF/A-3 und eingebettetes XML) und veraPDF (Docker); das eingebettete XML muss dem
//    einzeln abgerufenen gleichen.
//
// Voraussetzung: npm run build, Java 17+, Docker (für veraPDF; lokal sonst übersprungen, in der CI
// Pflicht) und ein Chromium (Edge/Chrome oder CHROMIUM_PATH) für das PDF.
// Werkzeuge und Prüfsummen: pruefer.json. Ergebnis und Berichte: ausgabe/erechnung/.
import { execFileSync, spawn } from 'node:child_process';
import {
	closeSync,
	existsSync,
	mkdirSync,
	openSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { join, resolve } from 'node:path';
import { holePruefer, LISTE } from './pruefer.mjs';

const WURZEL = resolve(import.meta.dirname, '../..');
const AUSGABE = join(import.meta.dirname, 'ausgabe/erechnung');
const DATEN = join(AUSGABE, 'daten');
const DATEIEN = join(AUSGABE, 'dateien');
const BERICHTE = join(AUSGABE, 'berichte');
const PORT = 3912;
const BASIS = `http://127.0.0.1:${PORT}`;
const CI = Boolean(process.env.CI);
const XRECHNUNG_ID = 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0';

if (!existsSync(join(WURZEL, 'build/index.js'))) {
	console.error('build/index.js fehlt – vorher npm run build.');
	process.exit(1);
}
const werkzeuge = await holePruefer();
rmSync(AUSGABE, { recursive: true, force: true });
for (const o of [DATEIEN, BERICHTE]) mkdirSync(o, { recursive: true });

// ------------------------------------------------------------------ 1. Fallmatrix
execFileSync(
	process.execPath,
	[join(WURZEL, 'node_modules/vitest/vitest.mjs'), '--run', 'erechnungMatrix'],
	{ cwd: WURZEL, env: { ...process.env, ERECHNUNG_MATRIX: DATEN }, stdio: 'inherit' }
);
const faelle = JSON.parse(readFileSync(join(DATEN, 'faelle.json'), 'utf8'));

// ------------------------------------------------------------------ 2. Abrufen
const server = spawn(process.execPath, ['build/index.js'], {
	cwd: WURZEL,
	env: {
		...process.env,
		DATABASE_URL: join(DATEN, 'rechenschaft.db'),
		PORT: String(PORT),
		HOST: '127.0.0.1',
		ORIGIN: BASIS
	},
	stdio: ['ignore', 'pipe', 'pipe']
});
server.stderr.on('data', (d) => process.stderr.write(d));
try {
	let bereit = false;
	for (let i = 0; i < 80 && !bereit; i++) {
		try {
			bereit = (await fetch(`${BASIS}/`, { redirect: 'manual' })).status < 500;
		} catch {
			await new Promise((r) => setTimeout(r, 250)); // Server startet noch
		}
	}
	if (!bereit) throw new Error('Server antwortet nicht.');
	for (const f of faelle) {
		for (const art of ['xml', 'pdf']) {
			const a = await fetch(`${BASIS}/rechnungen/${f.id}/${art}`);
			if (a.status !== 200)
				throw new Error(`${f.name}: /${art} HTTP ${a.status} ${(await a.text()).slice(0, 300)}`);
			writeFileSync(join(DATEIEN, `${f.name}.${art}`), Buffer.from(await a.arrayBuffer()));
		}
	}
} finally {
	server.kill();
}

// ------------------------------------------------------------------ 3. Prüfen
const ergebnisse = new Map(faelle.map((f) => [f.name, []]));
let fehler = 0;
function pruefe(fall, werkzeug, ok, detail = '') {
	ergebnisse.get(fall).push({ werkzeug, ok, detail });
	if (!ok) fehler++;
	console.log(`${ok ? 'OK    ' : 'FEHLER'} ${fall}: ${werkzeug}${detail ? ` – ${detail}` : ''}`);
}

/** Aufruf, Ausgabe auch bei Exit-Code ≠ 0 (die Werkzeuge melden Befunde so) */
function aufruf(programm, argumente, optionen = {}) {
	try {
		return execFileSync(programm, argumente, {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe'],
			maxBuffer: 64 * 1024 * 1024,
			...optionen
		});
	} catch (e) {
		if (e.code === 'ENOENT') throw e;
		return String(e.stdout ?? '') + String(e.stderr ?? '');
	}
}

// Inhalt der XML-Dateien: Profil, Belegart und fallbezogene Angaben
const profile = new Set();
for (const f of faelle) {
	const xml = readFileSync(join(DATEIEN, `${f.name}.xml`), 'utf8');
	const profil = /<ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>([^<]+)</.exec(xml)?.[1];
	profile.add(profil);
	pruefe(f.name, 'Profil XRechnung 3.0', profil === XRECHNUNG_ID, profil);
	const typ = /<rsm:ExchangedDocument>.*?<ram:TypeCode>(\d+)</s.exec(xml)?.[1];
	const storno = f.name.endsWith('-storno');
	pruefe(f.name, `Belegart ${storno ? '384' : '380'}`, typ === (storno ? '384' : '380'), typ);
	const kategorien = [...xml.matchAll(/<ram:CategoryCode>(\w+)</g)].map((m) => m[1]);
	const klein = f.name.startsWith('kleinunternehmer');
	pruefe(
		f.name,
		klein ? 'Steuerkategorie E' : 'Steuerkategorie S',
		kategorien.length > 0 && kategorien.every((k) => k === (klein ? 'E' : 'S')),
		[...new Set(kategorien)].join(', ')
	);
	if (f.name === 'regel-b2g')
		pruefe(
			f.name,
			'Leitweg-ID als BuyerReference',
			xml.includes('<ram:BuyerReference>04011000-1234512345-06</ram:BuyerReference>')
		);
}

// KoSIT-Validator: alle XML-Dateien in einem Lauf, ein Bericht je Datei
{
	const ziel = join(BERICHTE, 'kosit');
	const xmls = faelle.map((f) => join(DATEIEN, `${f.name}.xml`));
	const k = werkzeuge.konfiguration;
	// stdin aus einer leeren Datei: KoSIT fragt stdin nach hereingereichten Daten ab, und unter
	// Windows scheitert das an geschlossenem stdin wie an einer Pipe („Unzulässige Funktion“)
	writeFileSync(join(BERICHTE, 'leer'), '');
	const leer = openSync(join(BERICHTE, 'leer'), 'r');
	const log = aufruf(
		'java',
		[
			'-jar',
			werkzeuge.kositJar,
			'-s',
			join(k, 'scenarios.xml'),
			'-r',
			k,
			'-o',
			ziel,
			'-h',
			...xmls
		],
		{ stdio: [leer, 'pipe', 'pipe'] }
	);
	closeSync(leer);
	writeFileSync(join(BERICHTE, 'kosit.log'), log);
	for (const f of faelle) {
		const datei = join(ziel, `${f.name}-report.xml`);
		const bericht = existsSync(datei) ? readFileSync(datei, 'utf8') : '';
		const angenommen = /<rep:accept\b/.test(bericht);
		const szenario = /<s:name>([^<]+)<\/s:name>/.exec(bericht)?.[1];
		pruefe(
			f.name,
			'KoSIT-Validator',
			angenommen,
			bericht ? (szenario ?? '') : 'kein Bericht (siehe berichte/kosit.log)'
		);
	}
}

// Mustang: XML und PDF validieren, eingebettetes XML herausholen und vergleichen
const mustang = (argumente) =>
	aufruf('java', ['-jar', werkzeuge.mustangJar, '--no-notices', ...argumente], { cwd: DATEIEN });
const zusammenfassung = (bericht) =>
	/<summary status="(\w+)"/.exec(bericht)?.[1] ?? 'kein Ergebnis';
for (const f of faelle) {
	for (const art of ['xml', 'pdf']) {
		const bericht = mustang(['--action', 'validate', '--source', `${f.name}.${art}`]);
		writeFileSync(join(BERICHTE, `mustang-${f.name}.${art}.xml`), bericht);
		const status = zusammenfassung(bericht);
		pruefe(f.name, `Mustang ${art.toUpperCase()}`, status === 'valid', status);
	}
	const extrahiert = join(BERICHTE, `${f.name}.eingebettet.xml`);
	mustang(['--action', 'extract', '--source', `${f.name}.pdf`, '--out', extrahiert]);
	pruefe(
		f.name,
		'eingebettetes XML = XML-Abruf',
		existsSync(extrahiert) &&
			readFileSync(extrahiert).equals(readFileSync(join(DATEIEN, `${f.name}.xml`)))
	);
}

// veraPDF (PDF/A-3b) im Container: ein Lauf über alle PDFs
let verapdfGelaufen = false;
try {
	const bericht = aufruf('docker', [
		'run',
		'--rm',
		'--network',
		'none',
		'-v',
		`${DATEIEN}:/daten:ro`,
		werkzeuge.verapdfImage,
		'--flavour',
		'3b',
		'--format',
		'mrr',
		...faelle.map((f) => `/daten/${f.name}.pdf`)
	]);
	writeFileSync(join(BERICHTE, 'verapdf.xml'), bericht);
	verapdfGelaufen = /<report\b/.test(bericht);
	if (!verapdfGelaufen) {
		console.log(bericht.slice(0, 2000));
		throw new Error('veraPDF lieferte keinen Bericht (Docker läuft?)');
	}
	for (const f of faelle) {
		const teil = new RegExp(
			`<job>\\s*<item[^>]*>\\s*<name>/daten/${f.name}\\.pdf</name>.*?</job>`,
			's'
		).exec(bericht)?.[0];
		const konform = /<validationReport[^>]*isCompliant="true"/.test(teil ?? '');
		const regeln = [...(teil ?? '').matchAll(/<rule [^>]*clause="([^"]+)"/g)].map((m) => m[1]);
		pruefe(f.name, 'veraPDF PDF/A-3b', konform, konform ? '' : `Klauseln ${regeln.join(', ')}`);
	}
} catch (e) {
	if (CI || verapdfGelaufen) throw e;
	console.log(`HINWEIS veraPDF übersprungen (${e.code === 'ENOENT' ? 'kein Docker' : e.message}).`);
}

// ------------------------------------------------------------------ Bericht
const { kosit, xrechnung, mustang: m, verapdf } = LISTE;
const werkzeugZeile = [
	`${kosit.name} ${kosit.version}`,
	`${xrechnung.name} ${xrechnung.version}`,
	`${m.name} ${m.version}`,
	verapdfGelaufen ? `${verapdf.name} ${verapdf.version}` : `${verapdf.name} nicht gelaufen`
].join(', ');
const bericht = [
	'# E-Rechnungs-Prüfung',
	'',
	`Stand: ${new Date().toISOString()}`,
	`Profil: ${[...profile].join(', ')} (XRechnung 3.0, CII) als XML und PDF/A-3b mit eingebettetem XML`,
	`Werkzeuge: ${werkzeugZeile}`,
	'',
	'| Fall | Beschreibung | Nummer | Ergebnis |',
	'| --- | --- | --- | --- |',
	...faelle.map((f) => {
		const e = ergebnisse.get(f.name);
		const falsch = e.filter((x) => !x.ok).map((x) => x.werkzeug);
		return `| ${f.name} | ${f.beschreibung} | ${f.nummer} | ${falsch.length ? `FEHLER: ${falsch.join(', ')}` : `${e.length} Prüfungen bestanden`} |`;
	}),
	''
].join('\n');
writeFileSync(join(AUSGABE, 'bericht.md'), bericht);
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, bericht);

console.log(`\n${werkzeugZeile}`);
console.log(
	fehler
		? `${fehler} Prüfung(en) fehlgeschlagen. Berichte: ${BERICHTE}`
		: `Alle ${faelle.length} Fälle bestanden. Dateien und Berichte: ${AUSGABE}`
);
process.exit(fehler ? 1 : 0);
