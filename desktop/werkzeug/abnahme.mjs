// Abnahme S1 (Plan Abschnitt 12): In der installierten App eine Rechnung anlegen, abschließen, als
// PDF/A-3 mit XRechnung ausgeben und nach einem Neustart wieder öffnen. Prüft dazu, dass die
// Datenbank verschlüsselt ist und Thema-Cookies über die Brücke einen Neustart überstehen.
//
// Voraussetzung: node testbasis.mjs (Klartext-Bestand, wird beim ersten Start verschlüsselt).
// Programm: paket/win-unpacked/Rechenschaft.exe, sonst Electron mit desktop/app (npm start).
// Mit MUSTANG_JAR=… (oder Mustang aus pruefer.json in .local/pruefer/, z. B. nach einem Lauf von
// erechnung.mjs) werden PDF und XML zusätzlich geprüft: veraPDF (PDF/A-3), EN 16931 und XRechnung.
import { execFileSync, spawn } from 'node:child_process';
import {
	cpSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { programm as holeProgramm } from './programm.mjs';
import { LISTE as PRUEFER_LISTE, ORDNER as PRUEFER } from './pruefer.mjs';

const WURZEL = resolve(import.meta.dirname, '../..');
const AUSGABE = join(import.meta.dirname, 'ausgabe');
const require = createRequire(join(WURZEL, 'package.json'));
const { _electron } = require('playwright-core');
const TITEL = 'Abnahme S1 Beispielleistung';

const programm = holeProgramm(existsSync(join(WURZEL, 'desktop/paket/win-unpacked')));
const env = Object.fromEntries(
	Object.entries(process.env).filter(([k]) => k !== 'ELECTRON_RUN_AS_NODE')
);
// Keine Verbindung zu GitHub während der Abnahme (Updater bleibt aus, die Brücke wird trotzdem geprüft)
env.RECHENSCHAFT_KEINE_UPDATES = '1';

const daten = join(AUSGABE, 'abnahme');
rmSync(daten, { recursive: true, force: true });
rmSync(`${daten}-profil`, { recursive: true, force: true });
cpSync(join(AUSGABE, 'basis'), daten, { recursive: true });
const ergebnis = join(AUSGABE, 'abnahme-ergebnis');
rmSync(ergebnis, { recursive: true, force: true });
mkdirSync(ergebnis, { recursive: true });

let fehler = 0;
function pruefe(bedingung, text) {
	console.log(`${bedingung ? 'OK    ' : 'FEHLER'} ${text}`);
	if (!bedingung) fehler++;
}

/** CSP-Verletzungen in allen App-Fenstern (Bedrohungsmodell T2): jede ist ein Fehler */
const cspVerstoesse = [];
function beobachteCsp(seite) {
	seite.on('console', (m) => {
		if (/Content Security Policy/i.test(m.text()))
			cspVerstoesse.push(`${seite.url()}: ${m.text()}`);
	});
}

async function starte() {
	const app = await _electron.launch({ ...programm, env: { ...env, RECHENSCHAFT_DATEN: daten } });
	app.on('window', beobachteCsp);
	for (const w of app.windows()) beobachteCsp(w);
	const fenster = await app.firstWindow();
	// Erst warten, bis die Startseite der App wirklich geladen ist – sonst überholt deren Laden ein
	// folgendes goto (zufällige Fehlschläge nach dem Neustart).
	await fenster.waitForURL(/^app:\/\/rechenschaft\//);
	await fenster.waitForLoadState('load');
	return { app, fenster };
}

/** Anfrage aus der Seite heraus (wie ein Formular), Antwort als Text oder Base64 */
const anfrage = (fenster, pfad, felder, binaer = false) =>
	fenster.evaluate(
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
			return {
				status: a.status,
				url: a.url,
				typ: a.headers.get('content-type'),
				name: a.headers.get('content-disposition'),
				inhalt
			};
		},
		{ pfad, felder, binaer }
	);

// ------------------------------------------------------------------ Erster Start
let id, nummer, pdf1;
{
	const { app, fenster } = await starte();
	try {
		// Keine Anmeldung: Die App öffnet direkt, eine Anmeldeseite gibt es nicht
		pruefe(
			new URL(fenster.url()).pathname === '/',
			`ohne Anmeldung direkt in der App (${fenster.url()})`
		);
		pruefe((await anfrage(fenster, '/login')).status === 404, 'keine Anmeldeseite');
		// CSP wird gesendet und wirkt: ein eingeschleustes Inline-Skript läuft nicht
		const csp = await fenster.evaluate(async () =>
			(await fetch('/')).headers.get('content-security-policy')
		);
		pruefe(
			/script-src 'self'[^;]* 'nonce-/.test(csp ?? '') && /object-src 'none'/.test(csp ?? ''),
			'CSP-Kopf gesetzt'
		);
		const lief = await fenster.evaluate(async () => {
			const s = document.createElement('script');
			s.textContent = 'window.__eingeschleust = true';
			document.body.append(s);
			await new Promise((r) => setTimeout(r, 100));
			return window.__eingeschleust === true;
		});
		pruefe(!lief, 'eingeschleustes Inline-Skript wird blockiert');
		cspVerstoesse.length = 0; // der absichtliche Verstoß zählt nicht
		// Eine Instanz je Profil: ein zweiter Start auf denselben Daten endet sofort, die erste läuft weiter
		const zweite = spawn(programm.executablePath, programm.args ?? [], {
			env: { ...env, RECHENSCHAFT_DATEN: daten },
			stdio: 'ignore'
		});
		const ende = await Promise.race([
			new Promise((r) => zweite.once('exit', (code) => r(code))),
			new Promise((r) => setTimeout(() => r('läuft noch'), 20_000))
		]);
		if (ende === 'läuft noch') zweite.kill();
		pruefe(ende === 0, `zweiter Start auf demselben Profil endet sofort (${ende})`);
		pruefe((await anfrage(fenster, '/')).status === 200, 'erste Instanz arbeitet weiter');

		// Brücke: Thema setzen; die Seite sieht nur freigegebene Cookies, nie die Sitzung
		const kekse = await fenster.evaluate(() => {
			window.rechenschaftDesktop.setzeKeks('thema=dunkel; path=/; max-age=31536000; SameSite=Lax');
			window.rechenschaftDesktop.setzeKeks('sitzung=boese; path=/');
			return window.rechenschaftDesktop.kekse();
		});
		pruefe(kekse === 'thema=dunkel', `Brücke liefert nur freigegebene Cookies („${kekse}“)`);

		const kunden = await anfrage(fenster, '/kunden');
		// Server-HTML: resolve() liefert relative Pfade („./kunden/3“)
		const kundeId = /href="(?:\.\.?)?\/kunden\/(\d+)"/.exec(kunden.inhalt)?.[1];
		pruefe(Boolean(kundeId), `Kunde gefunden (${kundeId})`);

		// Formular-Aktionen antworten fetch-Aufrufen mit JSON ({ type: 'redirect' | 'success' | 'failure' })
		const neu = JSON.parse((await anfrage(fenster, '/rechnungen?/neu', {})).inhalt);
		id = /\/rechnungen\/(\d+)\/bearbeiten/.exec(neu.location ?? '')?.[1];
		pruefe(Boolean(id), `Entwurf angelegt (${neu.location})`);

		const formular = (await anfrage(fenster, `/rechnungen/${id}/bearbeiten`)).inhalt;
		const zahlungsbedingungId = /name="zahlungsbedingungId"[\s\S]*?<option[^>]*value="(\d+)"/.exec(
			formular
		)?.[1];
		pruefe(Boolean(zahlungsbedingungId), `Zahlungsbedingung gefunden (${zahlungsbedingungId})`);
		const heute = new Date().toISOString().slice(0, 10);
		const position = {
			artikelId: null,
			artikelnummer: '',
			bezeichnung: TITEL,
			beschreibung: '',
			menge: '2',
			einheitName: 'Std.',
			einheitCode: 'HUR',
			preis: '80,00',
			rabatt: ''
		};
		const gespeichert = await anfrage(fenster, `/rechnungen/${id}/bearbeiten?/speichern`, {
			kundeId,
			zahlungsbedingungId,
			rechnungsdatum: heute,
			leistungVon: heute,
			titel: TITEL,
			positionen: JSON.stringify([position]),
			eRechnungSchalter: '1',
			eRechnung: 'on',
			danach: 'ansicht'
		});
		const g = JSON.parse(gespeichert.inhalt);
		pruefe(
			g.location === `/rechnungen/${id}`,
			`Entwurf gespeichert (${gespeichert.inhalt.slice(0, 200)})`
		);

		// Ohne bestätigtes Notfallblatt kein Abschluss (S4)
		const gesperrt = JSON.parse(
			(await anfrage(fenster, `/rechnungen/${id}?/abschliessen`, { vorgang: 'abnahme-0' })).inhalt
		);
		pruefe(
			gesperrt.type === 'failure' && /Notfallblatt/.test(JSON.stringify(gesperrt.data)),
			'Abschluss ohne Notfallblatt gesperrt'
		);
		const blatt = await anfrage(fenster, '/einstellungen/datensicherung/notfallblatt', null, true);
		pruefe(
			blatt.status === 200 &&
				blatt.typ === 'application/pdf' &&
				Buffer.from(blatt.inhalt, 'base64').subarray(0, 4).toString() === '%PDF',
			'Notfallblatt als PDF'
		);
		await anfrage(fenster, '/einstellungen/datensicherung?/notfallblatt', {});

		const abschluss = await anfrage(fenster, `/rechnungen/${id}?/abschliessen`, {
			vorgang: 'abnahme-1'
		});
		const a = JSON.parse(abschluss.inhalt);
		pruefe(a.type === 'success', `Abschluss (${abschluss.inhalt.slice(0, 200)})`);
		// Doppelt gesendet (gleiche Vorgangskennung): dasselbe Ergebnis, keine zweite Nummer
		const zweit = JSON.parse(
			(await anfrage(fenster, `/rechnungen/${id}?/abschliessen`, { vorgang: 'abnahme-1' })).inhalt
		);
		pruefe(
			zweit.type === 'success' && zweit.data === a.data,
			`Abschluss wiederholbar (${JSON.stringify(zweit).slice(0, 120)})`
		);

		const p = await anfrage(fenster, `/rechnungen/${id}/pdf`, null, true);
		pdf1 = Buffer.from(p.inhalt, 'base64');
		nummer = /Rechnung[-_ ]?([\w-]+)\.pdf/i.exec(p.name ?? '')?.[1] ?? id;
		pruefe(p.typ?.includes('pdf') && pdf1.length > 10000, `PDF (${pdf1.length} B, ${p.name})`);
		writeFileSync(join(ergebnis, 'rechnung.pdf'), pdf1);
		pruefe(pdf1.includes('pdfaid:part') || pdf1.includes('pdfaid'), 'PDF trägt PDF/A-Kennung');
		pruefe(/\.xml/i.test(pdf1.toString('latin1')), 'PDF enthält eine eingebettete XML');

		// Updates: Brücke, Version, Kanal wird gespeichert
		const upd = await fenster.evaluate(async () => {
			const a = window.rechenschaftDesktop.aktualisierung;
			const vorher = await a.status();
			await a.setzeKanal('stabil');
			const stabil = await a.status();
			await a.setzeKanal('beta');
			return { vorher, stabil, nachher: await a.status() };
		});
		pruefe(
			/^\d+\.\d+\.\d+/.test(upd.vorher?.version ?? '') &&
				// Ohne eigene Wahl: Vorabversionen hören auf „Beta“, stabile auf „Stabil“
				upd.vorher.kanal === (upd.vorher.version.includes('-') ? 'beta' : 'stabil') &&
				upd.stabil.kanal === 'stabil' &&
				upd.nachher.kanal === 'beta',
			`Updates: Version ${upd.vorher?.version}, Kanal umschaltbar`
		);
		pruefe(
			JSON.parse(readFileSync(join(daten, 'desktop.json'), 'utf8')).updateKanal === 'beta',
			'Update-Kanal in desktop.json gespeichert'
		);
		// Automatische Suche: ohne Entscheidung aus, danach an- und abschaltbar
		const auto = await fenster.evaluate(async () => {
			const a = window.rechenschaftDesktop.aktualisierung;
			const vorher = (await a.status()).automatisch;
			await a.setzeAutomatisch(true);
			const an = (await a.status()).automatisch;
			const ok = await a.setzeAutomatisch(false);
			return { vorher, an, ok, nachher: (await a.status()).automatisch };
		});
		pruefe(
			auto.vorher === null &&
				auto.an === true &&
				auto.ok === true &&
				auto.nachher === false &&
				JSON.parse(readFileSync(join(daten, 'desktop.json'), 'utf8')).updatesPruefen === false,
			'Automatische Update-Suche erst nach Entscheidung, abschaltbar und in desktop.json gespeichert'
		);

		// Benachrichtigungen kommen als Systemmeldung (nicht per Web-Push)
		const test = JSON.parse(
			(await anfrage(fenster, '/einstellungen/benachrichtigungen?/test', {})).inhalt
		);
		const testDaten = JSON.parse(test.data ?? '[]'); // devalue: [Objekt mit Verweisen, …Werte]
		pruefe(
			test.type === 'success' && testDaten[testDaten[0]?.gesendet] === 1,
			`Testbenachrichtigung als Systemmeldung (${test.data?.slice(0, 80)})`
		);

		const ruecknahme = JSON.parse(
			(await anfrage(fenster, `/rechnungen/${id}?/zuruecknehmen`, {})).inhalt
		);
		pruefe(
			ruecknahme.type === 'failure' && /ausgegeben/.test(ruecknahme.data),
			'nach dem PDF-Abruf keine Rücknahme mehr'
		);

		const x = await anfrage(fenster, `/rechnungen/${id}/xml`);
		pruefe(x.status === 200 && x.inhalt.includes('CrossIndustryInvoice'), `XRechnung (${x.name})`);
		writeFileSync(join(ergebnis, 'rechnung.xml'), x.inhalt);
	} finally {
		await app.close();
	}
}

// ------------------------------------------------------------------ Verschlüsselung auf der Platte
{
	const kopf = readFileSync(join(daten, 'rechenschaft.db')).subarray(0, 16).toString('latin1');
	pruefe(kopf !== 'SQLite format 3\0', 'Datenbank verschlüsselt (kein SQLite-Klartextkopf)');
	const klartext = ['rechenschaft.db', 'rechenschaft.db-wal']
		.filter((d) => existsSync(join(daten, d)))
		.some((d) => readFileSync(join(daten, d)).includes(TITEL));
	pruefe(!klartext, 'Rechnungstext steht nicht im Klartext in Datenbank oder WAL');
	pruefe(
		existsSync(join(daten, 'schluessel.bin')),
		'Schlüssel liegt (über safeStorage verschlüsselt) vor'
	);
	const update = join(daten, 'update');
	const klarKopien = existsSync(update)
		? readdirSync(update).filter(
				(d) => readFileSync(join(update, d)).subarray(0, 15).toString() === 'SQLite format 3'
			)
		: [];
	pruefe(klarKopien.length === 0, 'keine Klartext-Kopien in update/');
	const keksDatei = readFileSync(join(daten, 'cookies.json'), 'utf8');
	pruefe(!keksDatei.includes('boese'), 'Brücke setzt keine fremden Cookies');
	pruefe(
		!keksDatei.includes('rs_sitzung'),
		'keine Sitzung in cookies.json (Betrieb ohne Anmeldung)'
	);

	// Abgelegte Dateien (Belege, PDF, XML, auch aus dem übernommenen Bestand) verschlüsselt
	const alle = (o) =>
		existsSync(o)
			? readdirSync(o, { withFileTypes: true }).flatMap((e) =>
					e.isDirectory() ? alle(join(o, e.name)) : [join(o, e.name)]
				)
			: [];
	const abgelegt = alle(join(daten, 'dateien'));
	const offen = abgelegt.filter(
		(d) => readFileSync(d).subarray(0, 8).toString('latin1') !== 'RSDATEI1'
	);
	pruefe(
		abgelegt.length > 0 && offen.length === 0,
		`abgelegte Dateien verschlüsselt (${abgelegt.length - offen.length}/${abgelegt.length})`
	);
	// Rechnungstext nirgends im Klartext – weder im Datenordner noch im Chromium-Profil
	const profil = `${daten}-profil`; // Chromium-Profil des Testlaufs (main.mjs)
	const fundorte = [...alle(daten), ...alle(profil)].filter((d) => {
		try {
			return readFileSync(d).includes(TITEL);
		} catch {
			return false; // gesperrte Dateien des laufenden Profils
		}
	});
	pruefe(
		fundorte.length === 0,
		`Rechnungstext nirgends im Klartext${fundorte.length ? ': ' + fundorte.join(', ') : ''}`
	);
}

// ------------------------------------------------------------------ Neustart
{
	const { app, fenster } = await starte();
	try {
		await fenster.goto(`app://rechenschaft/rechnungen/${id}`);
		await fenster.waitForURL(`app://rechenschaft/rechnungen/${id}`).catch(() => {});
		await fenster.waitForLoadState('load');
		const text = await fenster.textContent('body');
		pruefe(
			fenster.url().endsWith(`/rechnungen/${id}`),
			`nach Neustart angemeldet und Rechnung geöffnet (${fenster.url()})`
		);
		pruefe(text.includes(TITEL) || text.includes(nummer), `Rechnung ${nummer} wieder da`);
		const thema = await fenster.evaluate(() => document.documentElement.dataset.theme);
		pruefe(thema === 'dark', `Thema übersteht den Neustart (${thema})`);
		const p = await anfrage(fenster, `/rechnungen/${id}/pdf`, null, true);
		const pdf2 = Buffer.from(p.inhalt, 'base64');
		pruefe(p.status === 200 && pdf2.length > 10000, `PDF nach Neustart (${pdf2.length} B)`);
	} finally {
		await app.close();
	}
}

// ------------------------------------------------------------------ Validatoren (optional)
const jar =
	process.env.MUSTANG_JAR ??
	join(PRUEFER, `mustang-${PRUEFER_LISTE.mustang.version}`, 'mustang.jar');
if (existsSync(jar)) {
	for (const datei of ['rechnung.pdf', 'rechnung.xml']) {
		let bericht;
		try {
			bericht = execFileSync(
				'java',
				['-jar', jar, '--no-notices', '--action', 'validate', '--source', datei],
				{
					cwd: ergebnis,
					encoding: 'utf8',
					stdio: ['ignore', 'pipe', 'pipe']
				}
			);
		} catch (e) {
			bericht = String(e.stdout ?? '') + String(e.stderr ?? '');
		}
		writeFileSync(join(ergebnis, `${datei}.bericht.xml`), bericht);
		pruefe(
			/<summary status="valid"\s*\/>/.test(bericht),
			`Mustang ${datei}: ${/<summary status="(\w+)"/.exec(bericht)?.[1] ?? 'kein Ergebnis'}`
		);
	}
} else {
	console.log('HINWEIS Mustang-CLI nicht gefunden – PDF/A- und XRechnung-Prüfung übersprungen.');
}

pruefe(cspVerstoesse.length === 0, `keine CSP-Verletzungen (${cspVerstoesse.length})`);
for (const v of cspVerstoesse.slice(0, 5)) console.log(`       ${v.slice(0, 300)}`);

console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen.` : '\nAbnahme bestanden.');
console.log(`Ausgaben: ${ergebnis}`);
process.exit(fehler ? 1 : 0);
