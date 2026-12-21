// Datensicherung Ende zu Ende (S4, ADR 0003): Notfallblatt, Ordnerziel einrichten, sichern, und
// nur mit Notfallblatt (PDF) und Archiv den Datenstand öffnen – ohne die App und ohne Schlüsselbund.
// Dazu: Sicherung vor dem Beenden (gelungen und gescheitert) und ein beschädigter Stand bei der
// Übernahme, nach dem die App zum vorherigen Bestand zurückkehren muss.
// Läuft mit Electron und desktop/app, mit GEPACKT=1 gegen paket/win-unpacked.
// Voraussetzung: node testbasis.mjs
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { programm as holeProgramm } from './programm.mjs';

const WURZEL = resolve(import.meta.dirname, '../..');
const AUSGABE = join(import.meta.dirname, 'ausgabe');
const require = createRequire(join(WURZEL, 'package.json'));
const { _electron } = require('playwright-core');
const Cipher = require('better-sqlite3-multiple-ciphers');
const RESTIC = join(
	WURZEL,
	'desktop/restic',
	`${process.platform}-${process.arch}`,
	process.platform === 'win32' ? 'restic.exe' : 'restic'
);
const env = Object.fromEntries(
	Object.entries(process.env).filter(([k]) => k !== 'ELECTRON_RUN_AS_NODE')
);
env.RECHENSCHAFT_KEINE_UPDATES = '1';

let fehler = 0;
function pruefe(bedingung, text) {
	console.log(`${bedingung ? 'OK    ' : 'FEHLER'} ${text}`);
	if (!bedingung) fehler++;
}

const daten = join(AUSGABE, 'sicherung');
rmSync(daten, { recursive: true, force: true });
rmSync(`${daten}-profil`, { recursive: true, force: true });
cpSync(join(AUSGABE, 'basis'), daten, { recursive: true });
const ziele = mkdtempSync(join(tmpdir(), 'rs-sicherungsziel-'));

const anfrage = (f, pfad, felder, binaer = false) =>
	f.evaluate(
		async ({ pfad, felder, binaer }) => {
			const a = await fetch(
				pfad,
				felder ? { method: 'POST', body: new URLSearchParams(felder) } : {}
			);
			let inhalt;
			if (binaer) {
				const b = new Uint8Array(await a.arrayBuffer());
				let s = '';
				for (let i = 0; i < b.length; i += 0x8000)
					s += String.fromCharCode(...b.subarray(i, i + 0x8000));
				inhalt = btoa(s);
			} else inhalt = await a.text();
			return { status: a.status, typ: a.headers.get('content-type'), inhalt };
		},
		{ pfad, felder, binaer }
	);

async function pdfText(base64) {
	const pdfjs = await import(
		pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href
	);
	const doc = await pdfjs.getDocument({
		data: Uint8Array.from(Buffer.from(base64, 'base64')),
		isEvalSupported: false
	}).promise;
	let text = '';
	for (let i = 1; i <= doc.numPages; i++) {
		const { items } = await (await doc.getPage(i)).getTextContent();
		// Unterschnittene Schriften (macOS) kommen in Wortstücken: nur am Zeilenende trennen
		text += items.map((x) => x.str + (x.hasEOL ? '\n' : '')).join('') + '\n';
	}
	return text;
}

const resticCli = (archiv, passwort, args) =>
	execFileSync(RESTIC, args, {
		env: { ...process.env, RESTIC_REPOSITORY: archiv, RESTIC_PASSWORD: passwort },
		maxBuffer: 512 * 1024 * 1024
	});

async function warteAufSicherung(f) {
	for (let i = 0; i < 240; i++) {
		const s = JSON.parse((await anfrage(f, '/einstellungen/datensicherung/stand')).inhalt);
		if (!s.laeuft) return s;
		await new Promise((r) => setTimeout(r, 500));
	}
	throw new Error('Sicherung endet nicht');
}

const app = await _electron.launch({
	...holeProgramm(Boolean(process.env.GEPACKT)),
	env: { ...env, RECHENSCHAFT_DATEN: daten }
});
const archiv1 = join(ziele, 'erstes');
const archiv2 = join(ziele, 'beim-beenden');
let passwort, schluessel, pruefwert;
try {
	const f = await app.firstWindow();
	await f.waitForURL(/^app:\/\/rechenschaft\//);
	await f.waitForLoadState('load');

	// Notfallblatt: PDF mit Passwort und Schlüssel
	const blatt = await anfrage(f, '/einstellungen/datensicherung/notfallblatt', null, true);
	pruefe(blatt.typ === 'application/pdf', 'Notfallblatt als PDF');
	writeFileSync(join(AUSGABE, 'notfallblatt.pdf'), Buffer.from(blatt.inhalt, 'base64'));
	// Je nach Schrift des Systems trennt pdf.js anders und liefert „ü“ zerlegt
	const text = (await pdfText(blatt.inhalt)).normalize('NFKC');
	passwort = /([A-HJ-NP-Z2-9]{5}(?:-[A-HJ-NP-Z2-9]{5}){5})/.exec(text)?.[1];
	// 16 Vierergruppen hintereinander (pdf.js trennt sie mit Leerraum und Zeilenumbrüchen)
	schluessel = (/(?:[0-9A-F]{4}\s*){16}/.exec(text)?.[0] ?? '').replace(/\s/g, '').toLowerCase();
	pruefwert = /Prüfwert\s*:\s*((?:[0-9A-F]\s*){8})/.exec(text)?.[1].replace(/\s/g, '');
	// Erfundene Testdaten, deshalb darf der Ausschnitt ins Protokoll
	if (!pruefwert)
		console.log('Text um den Prüfwert:', JSON.stringify(/.{0,40}fwert[^]{0,80}/.exec(text)?.[0]));
	pruefe(
		Boolean(passwort) && schluessel.length === 64 && Boolean(pruefwert),
		'Passwort, Schlüssel und Prüfwert auf dem Blatt'
	);
	const nachgerechnet = createHmac('sha256', Buffer.from(schluessel, 'hex'))
		.update('rechenschaft-sicherung-pruefwert-v1')
		.digest('hex')
		.slice(0, 8)
		.toUpperCase();
	pruefe(
		nachgerechnet === pruefwert,
		`gelesener Schlüssel passt zum Prüfwert (${nachgerechnet} / ${pruefwert})`
	);
	await anfrage(f, '/einstellungen/datensicherung?/notfallblatt', {});

	// Ordnerziel einrichten und sichern
	const angelegt = JSON.parse(
		(
			await anfrage(f, '/einstellungen/datensicherung?/anlegen', {
				art: 'ordner',
				name: 'E2E',
				ordner: archiv1
			})
		).inhalt
	);
	pruefe(
		angelegt.type === 'success',
		`Ordnerziel eingerichtet (${JSON.stringify(angelegt.data ?? '').slice(0, 160)})`
	);
	await anfrage(f, '/einstellungen/datensicherung?/jetzt', {});
	await new Promise((r) => setTimeout(r, 300));
	const stand = await warteAufSicherung(f);
	pruefe(
		stand.ampel.farbe !== 'rot',
		`Ampel nach der Sicherung: ${stand.ampel.farbe} (${stand.ampel.text})`
	);

	// Nur mit Notfallblatt und Archiv – ohne App
	const schnappschuesse = JSON.parse(
		resticCli(archiv1, passwort, ['snapshots', '--json']).toString()
	);
	const tags = schnappschuesse.flatMap((s) => s.tags);
	pruefe(
		schnappschuesse.length === 2 && tags.includes('daten') && tags.includes('export'),
		'Datenstand und Export im Archiv'
	);
	const manifest = JSON.parse(
		resticCli(archiv1, passwort, ['dump', '--tag', 'daten', 'latest', '/manifest.json']).toString()
	);
	pruefe(
		manifest.schluesselPruefwert?.slice(0, 8).toUpperCase() === pruefwert,
		'Prüfwert vom Blatt passt zur Generation'
	);
	const dbDatei = join(ziele, 'wiederhergestellt.db');
	execFileSync(
		RESTIC,
		[
			'restore',
			'latest',
			'--tag',
			'daten',
			'--include',
			'/rechenschaft.db',
			'--target',
			join(ziele, 'restore')
		],
		{
			env: { ...process.env, RESTIC_REPOSITORY: archiv1, RESTIC_PASSWORD: passwort }
		}
	);
	cpSync(join(ziele, 'restore', 'rechenschaft.db'), dbDatei);
	const roh = resticCli(archiv1, passwort, [
		'dump',
		'--tag',
		'daten',
		'latest',
		'/rechenschaft.db'
	]);
	pruefe(
		!roh.subarray(0, 16).toString('latin1').startsWith('SQLite format 3') &&
			!roh.includes('Beispiel GmbH'),
		'Datenbank im Archiv verschlüsselt'
	);
	const db = new Cipher(dbDatei, { readonly: true });
	db.pragma(`key = '${schluessel}'`);
	const firma = db.prepare('select name from firmen order by id limit 1').get()?.name;
	db.close();
	pruefe(
		firma === 'Beispiel GmbH',
		`Schlüssel vom Blatt öffnet die gesicherte Datenbank (${firma})`
	);
	const zip = resticCli(archiv1, passwort, [
		'dump',
		'--tag',
		'export',
		'latest',
		'/Rechenschaft_Export.zip'
	]);
	pruefe(
		zip.subarray(0, 2).toString() === 'PK' && zip.includes('manifest.json'),
		'Export in offenen Formaten lesbar'
	);
	const dateienImArchiv = resticCli(archiv1, passwort, ['ls', '--tag', 'daten', 'latest'])
		.toString()
		.split('\n')
		.filter((z) => z.startsWith('/dateien/') && /\.[a-z]+$/.test(z));
	pruefe(
		dateienImArchiv.length === manifest.dateien.length && manifest.fehlend.length === 0,
		`Ablage vollständig (${dateienImArchiv.length} Dateien)`
	);

	// Zweites Ziel: noch nie gesichert → Sicherung beim Beenden
	const zweites = JSON.parse(
		(
			await anfrage(f, '/einstellungen/datensicherung?/anlegen', {
				art: 'ordner',
				name: 'Beim Beenden',
				ordner: archiv2
			})
		).inhalt
	);
	pruefe(zweites.type === 'success', 'zweites Ziel eingerichtet');
} finally {
	await app.close(); // löst die Sicherung vor dem Beenden aus
}
try {
	const s = JSON.parse(resticCli(archiv2, passwort, ['snapshots', '--json']).toString());
	pruefe(s.length === 2, `vor dem Beenden gesichert (${s.length} Schnappschüsse)`);
} catch (e) {
	pruefe(false, `vor dem Beenden gesichert (${String(e.message).slice(0, 120)})`);
}

// ------------------------------------------------------------------ Frischer Rechner: nur Notfallblatt + Archiv
// Neues Profil (eigener Datenordner, eigener Schlüssel). Wiederherstellen über den Assistenten,
// Neustart, dann sind die Daten da und Belege lassen sich öffnen.
const frisch = join(AUSGABE, 'sicherung-frisch');
rmSync(frisch, { recursive: true, force: true });
rmSync(`${frisch}-profil`, { recursive: true, force: true });
const frischEnv = { ...env, RECHENSCHAFT_DATEN: frisch, RECHENSCHAFT_KEIN_NEUSTART: '1' };
const beginn = Date.now();
{
	const app2 = await _electron.launch({
		...holeProgramm(Boolean(process.env.GEPACKT)),
		env: frischEnv
	});
	const ende = new Promise((r) => app2.process().once('exit', r));
	const f = await app2.firstWindow();
	await f.waitForURL(/\/einrichtung/);
	pruefe(
		new URL(f.url()).pathname === '/einrichtung',
		'frisches Profil startet in der Einrichtung'
	);
	const suche = JSON.parse(
		(
			await anfrage(f, '/einrichtung/wiederherstellen?/suchen', {
				art: 'ordner',
				ordner: archiv1,
				passwort,
				schluessel: schluessel.toUpperCase().match(/.{4}/g).join(' ')
			})
		).inhalt
	);
	const ergebnis = suche.type === 'success' ? JSON.parse(suche.data) : null;
	// SvelteKit liefert devalue-Daten; Token und erste Generation stehen darin
	const token = /[0-9a-f-]{36}/.exec(suche.data ?? '')?.[0];
	pruefe(
		suche.type === 'success' && Boolean(token),
		`Sicherungen im Ziel gefunden (${String(suche.data).slice(0, 100)})`
	);
	const falsch = JSON.parse(
		(
			await anfrage(f, '/einrichtung/wiederherstellen?/suchen', {
				art: 'ordner',
				ordner: archiv1,
				passwort: 'FALSC-HESPA-SSWOR-TXXXX-XXXXX-XXXXX',
				schluessel
			})
		).inhalt
	);
	pruefe(
		falsch.type === 'failure' && /passwort/i.test(falsch.data),
		'falsches Sicherungspasswort abgelehnt'
	);
	const w = JSON.parse(
		(
			await anfrage(f, '/einrichtung/wiederherstellen?/wiederherstellen', {
				token,
				schnappschuss: 'latest'
			})
		).inhalt
	);
	pruefe(
		w.type === 'success' && /neustart/.test(w.data),
		`Stand geprüft und vorbereitet (${String(w.data).slice(0, 160)})`
	);
	void ergebnis;
	await Promise.race([ende, new Promise((r) => setTimeout(r, 30_000))]);
}

// ------------------------------------------------------------------ Vorbereiteter Stand ist beschädigt
// Kopie des Profils: Die Datenbank des Stands wird unbrauchbar gemacht. Der Start muss scheitern und
// der nächste Start wieder den bisherigen (leeren) Bestand zeigen, mit Begründung.
{
	const defekt = join(AUSGABE, 'sicherung-defekt');
	for (const teil of ['', '-profil']) {
		rmSync(`${defekt}${teil}`, { recursive: true, force: true });
		cpSync(`${frisch}${teil}`, `${defekt}${teil}`, { recursive: true });
	}
	writeFileSync(join(defekt, 'wiederherstellung-stand/rechenschaft.db'), Buffer.alloc(8192, 7));
	const start = () =>
		_electron.launch({
			...holeProgramm(Boolean(process.env.GEPACKT)),
			env: { ...frischEnv, RECHENSCHAFT_DATEN: defekt }
		});
	// Erster Start: scheitert und beendet sich (Neustart ist in der Prüfung ausgeschaltet)
	try {
		const a = await start();
		await Promise.race([
			new Promise((r) => a.process().once('exit', r)),
			new Promise((r) => setTimeout(r, 30_000))
		]);
	} catch {
		// beendet sich, bevor Playwright verbunden ist
	}
	const b = await start();
	try {
		const f = await b.firstWindow();
		await f.waitForURL(/^app:\/\/rechenschaft\//);
		await f.waitForLoadState('load');
		pruefe(
			new URL(f.url()).pathname === '/einrichtung',
			`beschädigter Stand: zurück beim vorherigen Bestand (${f.url()})`
		);
		pruefe(
			/nicht übernommen|fehlgeschlagen|gescheitert/i.test(await f.textContent('body')),
			'die Einrichtung nennt die gescheiterte Wiederherstellung'
		);
	} finally {
		await b.close();
	}
}
{
	const app3 = await _electron.launch({
		...holeProgramm(Boolean(process.env.GEPACKT)),
		env: frischEnv
	});
	try {
		const f = await app3.firstWindow();
		await f.waitForURL(/^app:\/\/rechenschaft\//);
		await f.waitForLoadState('load');
		pruefe(
			new URL(f.url()).pathname === '/einstellungen/datensicherung',
			`nach dem Neustart: Datensicherung mit Hinweis (${f.url()})`
		);
		const seite = (await anfrage(f, '/einstellungen/datensicherung')).inhalt;
		pruefe(seite.includes('Wiederhergestellt'), 'Hinweis „Wiederhergestellt“');
		const kunden = (await anfrage(f, '/kunden')).inhalt;
		pruefe(kunden.includes('Grünwerk Gartenbau'), 'Kunden wieder da');
		let beleg = null;
		for (let id = 1; id <= 40 && !beleg; id++) {
			const a = await anfrage(f, `/dateien/${id}`, null, true);
			if (a.status === 200) beleg = a;
		}
		pruefe(
			beleg &&
				['%PDF', '<?xm'].includes(Buffer.from(beleg.inhalt, 'base64').subarray(0, 4).toString()),
			'Belege mit dem Schlüssel vom Blatt lesbar'
		);
		pruefe(seite.includes('E2E'), 'Sicherungsziele wiederhergestellt');

		const generationen = () =>
			new Set(
				JSON.parse(resticCli(archiv1, passwort, ['snapshots', '--json']).toString()).map((s) =>
					s.tags.find((t) => t.startsWith('gen:'))
				)
			).size;
		const vorher = generationen();

		// Ziel nicht erreichbar: Beenden fragt, statt den Fehler zu verschlucken
		renameSync(archiv1, `${archiv1}-weg`);
		const beende = async () => {
			const dialog = app3.waitForEvent('window');
			await app3.evaluate(({ app }) => void setTimeout(() => app.quit(), 50));
			const d = await dialog;
			await d.locator('#erneut').waitFor({ state: 'visible', timeout: 90_000 });
			return d;
		};
		let d = await beende();
		pruefe(!existsSync(archiv1), 'am fehlenden Ziel entsteht kein neues, leeres Archiv');
		pruefe(
			/E2E/.test(await d.textContent('#fehler')),
			'gescheiterte Sicherung beim Beenden nennt das Ziel'
		);
		await d.screenshot({ path: join(AUSGABE, 'beenden-fehler.png') });
		await d.click('#zurueck').catch(() => {});
		await new Promise((r) => setTimeout(r, 500));
		pruefe(
			(await anfrage(f, '/kunden')).status === 200 &&
				(await app3.evaluate(({ BrowserWindow }) =>
					BrowserWindow.getAllWindows().some((w) => w.isVisible())
				)),
			'„Zurück“ führt wieder in die App'
		);
		// Ziel wieder da: „Erneut versuchen“ sichert und beendet
		d = await beende();
		renameSync(`${archiv1}-weg`, archiv1);
		const ende = new Promise((r) => app3.process().once('exit', () => r(true)));
		await d.click('#erneut').catch(() => {});
		pruefe(
			await Promise.race([ende, new Promise((r) => setTimeout(() => r(false), 90_000))]),
			'„Erneut versuchen“ sichert und beendet die App'
		);
		const nachher = generationen();
		pruefe(nachher === vorher + 1, `eine Generation mehr im Archiv (${vorher} → ${nachher})`);
	} finally {
		if (existsSync(`${archiv1}-weg`)) renameSync(`${archiv1}-weg`, archiv1);
		await app3.close().catch(() => {});
	}
	pruefe(
		Date.now() - beginn < 60 * 60_000,
		`Wiederherstellung in ${Math.round((Date.now() - beginn) / 1000)} s (Ziel: unter einer Stunde)`
	);
}
rmSync(ziele, { recursive: true, force: true });

console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen.` : '\nSicherung bestanden.');
process.exit(fehler ? 1 : 0);
