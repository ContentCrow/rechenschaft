/**
 * Rechenschaft Desktop (Electron) – Hauptprozess.
 *
 * Der SvelteKit-Server (build/ aus adapter-node) läuft hier im Hauptprozess und ist NUR über das
 * eigene Protokoll app://rechenschaft erreichbar – es gibt keinen offenen Port, andere Programme
 * und Webseiten kommen nicht heran. PDFs druckt die Chromium-Engine der App (printToPDF).
 * Die Datenbank ist verschlüsselt (schluessel.mjs).
 */
import {
	app,
	BrowserWindow,
	dialog,
	ipcMain,
	net,
	Notification,
	powerMonitor,
	protocol,
	safeStorage,
	session,
	shell
} from 'electron';
import {
	createReadStream,
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	writeFileSync
} from 'node:fs';
import { hostname, release, totalmem, userInfo } from 'node:os';
import { extname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import {
	entfernePasswort,
	entsperre,
	legeMitPasswortAn,
	passwortStatus,
	SchluesselFehler,
	schluesseldienstVorhanden,
	setzePasswort,
	startZustand,
	wiederherstellen
} from './schluessel.mjs';
import updaterPaket from 'electron-updater';
import { gewaehlterKanal, starteAktualisierung } from './aktualisierung.mjs';
import { fensterVerwaltung } from './fenster.mjs';
import {
	bereiteVor,
	bestaetige,
	merkeRueckkehrVor,
	uebernimm,
	UebernahmeFehler
} from './wiederherstellung.mjs';

const SCHEMA = 'app';
const HOST = 'rechenschaft';
const URSPRUNG = `${SCHEMA}://${HOST}`;
/** Adresse, unter der SvelteKit die Anfragen sieht (.invalid ist reserviert, existiert nie im Netz) */
const INTERN = 'https://rechenschaft.invalid';
const startZeit = performance.now();
/** Hauptfenster und alle Fenster, die es öffnet – nicht Entsperr-, Druck- und Beenden-Fenster */
const inhaltsfenster = fensterVerwaltung({ durchsichtig: process.platform === 'darwin' });

protocol.registerSchemesAsPrivileged([
	{
		scheme: SCHEMA,
		privileges: {
			standard: true,
			secure: true,
			supportFetchAPI: true,
			stream: true,
			codeCache: true
		}
	}
]);

// Gebaute App (build/ + drizzle/): im Paket im app.asar (dort findet der Server seine node_modules),
// beim Entwickeln unter ./app. Beides über import.meta.dirname – das Arbeitsverzeichnis spielt keine Rolle.
const appVerzeichnis = join(import.meta.dirname, 'app');
process.env.RECHENSCHAFT_MIGRATIONEN = join(appVerzeichnis, 'drizzle');
const buildVerzeichnis = join(appVerzeichnis, 'build');

// Getrennte Profile: Nur das installierte Programm nutzt %APPDATA%/Rechenschaft (bzw. das
// Gegenstück unter macOS/Linux). Entwicklungsstarts und Tests berühren die echten Daten nie –
// auch nicht über den Schlüsselbund, der sie sonst entschlüsseln könnte.
if (process.env.RECHENSCHAFT_DATEN)
	app.setPath('userData', `${process.env.RECHENSCHAFT_DATEN}-profil`);
else if (!app.isPackaged)
	app.setPath('userData', join(app.getPath('appData'), 'Rechenschaft-Entwicklung'));
// Daten im Benutzerprofil; RECHENSCHAFT_DATEN überschreibt (Tests)
const datenVerzeichnis = process.env.RECHENSCHAFT_DATEN || join(app.getPath('userData'), 'daten');

// Ein Prozess je Profil: Zwei Instanzen auf demselben Bestand könnten Nummern doppelt vergeben,
// Schlüssel gleichzeitig anlegen oder Dateien überschreiben. Die Sperre hängt am userData-Ordner;
// ein zweiter Start holt das vorhandene Fenster nach vorn und endet.
if (!app.requestSingleInstanceLock()) {
	app.exit(0);
	process.exit(0);
}
app.on('second-instance', () => {
	if (gesperrt) {
		if (!beendenFenster) sperrFenster?.focus();
		return;
	}
	if (beendenFenster) return beendenFenster.focus();
	if (!hauptfenster) return;
	if (hauptfenster.isMinimized()) hauptfenster.restore();
	hauptfenster.show();
	hauptfenster.focus();
});
mkdirSync(datenVerzeichnis, { recursive: true });
process.env.DATABASE_URL = join(datenVerzeichnis, 'rechenschaft.db');
process.env.INTERNE_URL = URSPRUNG;
// Für den Server: Desktop-Betrieb (src/lib/server/betrieb.ts)
process.env.RECHENSCHAFT_DESKTOP = '1';
process.env.RECHENSCHAFT_VERSION_INFO = `v${app.getVersion()}`;
// Commit des Pakets (vorbereiten.mjs), zur Unterscheidung von Paketen derselben Version
try {
	const bau = JSON.parse(readFileSync(join(import.meta.dirname, 'app/bau.json'), 'utf8'));
	process.env.RECHENSCHAFT_BAU = String(bau.commit);
} catch {
	// Entwicklungsstand ohne Angabe
}
// Sicherungsprogramm (ADR 0003): im Paket unter resources/restic, beim Entwickeln aus restic-laden.mjs
process.env.RECHENSCHAFT_RESTIC = app.isPackaged
	? join(process.resourcesPath, 'restic', process.platform === 'win32' ? 'restic.exe' : 'restic')
	: join(
			import.meta.dirname,
			'restic',
			`${process.platform}-${process.arch}`,
			process.platform === 'win32' ? 'restic.exe' : 'restic'
		);

/** Drucker für src/lib/server/pdf.ts: rendert die Druckansicht in einem unsichtbaren Fenster. */
const DRUCK_ZEITLIMIT_MS = 60_000;
globalThis.__rechenschaftDrucker = async (url, { hintergrund }) => {
	if (!istIntern(url)) throw new Error('Drucken nur für Seiten der App.');
	const fenster = new BrowserWindow({
		show: false,
		webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
	});
	// Das unsichtbare Fenster verlässt die App nie und öffnet nichts
	fenster.webContents.on('will-navigate', (ereignis, ziel) => {
		if (!istIntern(ziel)) ereignis.preventDefault();
	});
	fenster.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
	// Hängt das Rendern (Schriften, Schleife), bricht der Druck ab statt die Anfrage zu blockieren
	let uhr;
	const zeitlimit = new Promise((_, nein) => {
		uhr = setTimeout(
			() => nein(new Error('PDF-Erzeugung hat zu lange gedauert.')),
			DRUCK_ZEITLIMIT_MS
		);
	});
	try {
		return await Promise.race([
			(async () => {
				await fenster.loadURL(url);
				await fenster.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
				return fenster.webContents.printToPDF({
					preferCSSPageSize: true,
					printBackground: hintergrund
				});
			})(),
			zeitlimit
		]);
	} finally {
		clearTimeout(uhr);
		fenster.destroy();
	}
};

/** Eigene Seite? Über den URL-Parser, nicht per Präfix (app://rechenschaft.evil o. Ä.) */
function istIntern(url) {
	try {
		const u = new URL(url);
		return u.protocol === `${SCHEMA}:` && u.host === HOST;
	} catch {
		return false;
	}
}
/** Externe Ziele nur im Browser bzw. Mailprogramm – nie file:, smb:, ms-*: oder eigene Schemata */
const EXTERN_ERLAUBT = new Set(['https:', 'http:', 'mailto:']);
function oeffneExtern(url) {
	try {
		if (EXTERN_ERLAUBT.has(new URL(url).protocol)) shell.openExternal(url);
	} catch {
		// keine gültige URL: nichts öffnen
	}
}
/** Schreiben in einem Zug: erst in eine Nachbardatei, dann umbenennen (kein halber Stand bei Absturz) */
function schreibeAtomar(datei, inhalt) {
	writeFileSync(`${datei}.neu`, inhalt);
	renameSync(`${datei}.neu`, datei);
}
function leseJson(datei) {
	try {
		return JSON.parse(readFileSync(datei, 'utf8'));
	} catch {
		return {};
	}
}

// ------------------------------------------------------------------ Fehlerprotokoll und Rückmeldung

/**
 * Fehler aus Hauptprozess, Oberfläche und Updater ins Fehlerprotokoll der App (verschlüsselte
 * Datenbank, src/lib/server/protokoll.ts). Den Eingang setzt der Server beim Start
 * (__rechenschaftProtokolliere); was davor passiert, wird bis dahin gesammelt.
 */
const vorDemStart = [];
const fehlerText = (e) => (e instanceof Error ? (e.stack ?? `${e.name}: ${e.message}`) : String(e));
function protokolliere(eintrag) {
	const eingang = globalThis.__rechenschaftProtokolliere;
	if (eingang) eingang(eintrag);
	else if (vorDemStart.length < 50) vorDemStart.push(eintrag);
}
function protokollNachStart() {
	for (const e of vorDemStart.splice(0)) protokolliere(e);
}
process.on('uncaughtExceptionMonitor', (e) =>
	protokolliere({ quelle: 'hauptprozess', meldung: fehlerText(e) })
);
process.on('unhandledRejection', (grund) => {
	console.error(grund);
	protokolliere({
		quelle: 'hauptprozess',
		meldung: `Unbehandelte Ablehnung: ${fehlerText(grund)}`
	});
});
app.on('child-process-gone', (_e, d) => {
	if (d.reason !== 'clean-exit')
		protokolliere({
			quelle: 'hauptprozess',
			meldung: `Prozess ${d.type} beendet: ${d.reason} (Code ${d.exitCode})`
		});
});

/** Fehler der Oberfläche (Konsole, Absturz, hängt) – höchstens 20 je Minute, falls eine Schleife wirft */
function beobachteOberflaeche(fenster) {
	let fensterStart = 0;
	let anzahl = 0;
	const pfad = () => {
		try {
			return new URL(fenster.webContents.getURL()).pathname;
		} catch {
			return '';
		}
	};
	const melde = (meldung) => {
		const jetzt = Date.now();
		if (jetzt - fensterStart > 60_000) [fensterStart, anzahl] = [jetzt, 0];
		if (++anzahl <= 20) protokolliere({ quelle: 'oberflaeche', pfad: pfad(), meldung });
	};
	fenster.webContents.on('console-message', (details) => {
		if (details.level !== 'error') return;
		const ort = details.sourceId ? `\n    bei ${details.sourceId}:${details.lineNumber}` : '';
		melde(`${details.message}${ort}`);
	});
	fenster.webContents.on('render-process-gone', (_e, d) =>
		melde(`Oberfläche beendet: ${d.reason} (Code ${d.exitCode})`)
	);
	fenster.on('unresponsive', () => melde('Oberfläche reagiert nicht'));
}

/** Für „Fehler melden“ (src/lib/server/rueckmeldung.ts): nur, was für die Fehlersuche zählt */
globalThis.__rechenschaftSystem = () => {
	const desktop = leseDesktop();
	const angaben = {
		Betrieb: app.isPackaged ? 'installiert' : 'Entwicklungsstart',
		'Update-Kanal': gewaehlterKanal(desktop, app.getVersion()) === 'beta' ? 'Beta' : 'Stabil',
		'Update-Suche': desktop.updatesPruefen === true ? 'automatisch' : 'nur von Hand',
		Betriebssystem: `${process.platform} ${process.getSystemVersion?.() || release()}`,
		Architektur: process.arch,
		Sprache: app.getLocale(),
		Arbeitsspeicher: `${Math.round(totalmem() / 2 ** 30)} GB`,
		Electron: process.versions.electron,
		Chromium: process.versions.chrome,
		Anwendungspasswort: passwortStatus(datenVerzeichnis).gesetzt ? 'ja' : 'nein',
		'Sperre nach Leerlauf': sperrMinuten() ? `${sperrMinuten()} min` : 'aus'
	};
	if (process.platform === 'linux')
		angaben.Schlüsseldienst = safeStorage.getSelectedStorageBackend?.() ?? 'unbekannt';
	// Werte, die die Anonymisierung zusätzlich ersetzt – werden nie gesendet
	let nutzer = '';
	try {
		nutzer = userInfo().username;
	} catch {
		// ohne Benutzerkonto (selten): nichts zu ersetzen
	}
	return { angaben, geheim: [nutzer, hostname()].filter(Boolean) };
};

/** Senden der Rückmeldung über den Netzwerkstack von Chromium (Proxy-Einstellungen des Systems) */
globalThis.__rechenschaftAbruf = (url, init) => net.fetch(url, init);

/**
 * Cookies verwaltet der Hauptprozess selbst: Chromium speichert keine Set-Cookie-Header aus
 * protocol.handle für eigene Protokolle. Die Werte liegen damit nie im Renderer. Gespeichert wird in
 * daten/cookies.json, damit eine Anmeldung einen Neustart übersteht.
 */
const keksDatei = join(datenVerzeichnis, 'cookies.json');
// Unlesbare Datei (Absturz beim Schreiben): mit Standardwerten weiter, Thema/Menü sind unkritisch
const kekse = new Map(Object.entries(leseJson(keksDatei)));
function keksKopf(pfad, nurFreigegebene = false) {
	const jetzt = Date.now();
	return [...kekse]
		.filter(([name]) => !nurFreigegebene || FREIE_KEKSE.has(name))
		.filter(([, k]) => (!k.ablauf || k.ablauf > jetzt) && pfad.startsWith(k.pfad))
		.map(([name, k]) => `${name}=${k.wert}`)
		.join('; ');
}
function merkeKekse(setCookies) {
	if (!setCookies.length) return;
	for (const zeile of setCookies) {
		const [paar, ...attribute] = zeile.split(';').map((s) => s.trim());
		const i = paar.indexOf('=');
		const name = paar.slice(0, i);
		const k = { wert: paar.slice(i + 1), pfad: '/', ablauf: 0 };
		for (const a of attribute) {
			const [schluessel, wert = ''] = a.split('=');
			const s = schluessel.toLowerCase();
			if (s === 'path') k.pfad = wert || '/';
			if (s === 'max-age') k.ablauf = Date.now() + Number(wert) * 1000;
			if (s === 'expires' && !k.ablauf) k.ablauf = Date.parse(wert) || 0;
		}
		if (k.ablauf && k.ablauf <= Date.now()) kekse.delete(name);
		else kekse.set(name, k);
	}
	schreibeAtomar(keksDatei, JSON.stringify(Object.fromEntries(kekse)));
}

/** Cookies, die die Seite über die Brücke (preload.cjs) lesen und setzen darf – nie die Sitzung */
const FREIE_KEKSE = new Set(['thema', 'menue']);
/**
 * IPC nur von eigenen Seiten und nur aus dem Hauptframe (kein iframe mit Beleg o. Ä.). Privilegierte
 * Aufrufe (Passwort, Updates, Sperre, Ordnerwahl) zusätzlich nur aus dem Hauptfenster.
 */
const vonEigenerSeite = (ereignis, nurHauptfenster = true) => {
	const frame = ereignis.senderFrame;
	if (!frame || frame !== ereignis.sender.mainFrame || !istIntern(frame.url)) return false;
	return !nurHauptfenster || ereignis.sender === hauptfenster?.webContents;
};
ipcMain.on('kekse:lesen', (ereignis) => {
	ereignis.returnValue = vonEigenerSeite(ereignis, false) ? keksKopf('/', true) : '';
});
ipcMain.on('kekse:setzen', (ereignis, zeile) => {
	const name = String(zeile).split('=')[0].trim();
	if (vonEigenerSeite(ereignis, false) && FREIE_KEKSE.has(name)) merkeKekse([String(zeile)]);
	ereignis.returnValue = true;
});

/** Ordner wählen (Übernahme der bisherigen Daten) – Systemdialog, liefert den Pfad oder null */
ipcMain.handle('dialog:ordner', async (ereignis, titel) => {
	if (!vonEigenerSeite(ereignis)) return null;
	const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(ereignis.sender), {
		title: String(titel ?? 'Ordner wählen'),
		properties: ['openDirectory']
	});
	return r.canceled ? null : (r.filePaths[0] ?? null);
});

// ------------------------------------------------------------------ Anwendungspasswort

/** Einstellungen → Konto & Daten: Passwort festlegen, ändern, entfernen (preload.cjs) */
const datenschluessel = () => globalThis.__rechenschaftDbSchluessel;
ipcMain.handle('passwort:status', (ereignis) =>
	vonEigenerSeite(ereignis) ? passwortStatus(datenVerzeichnis) : null
);
ipcMain.handle('passwort:setzen', async (ereignis, { alt, neu } = {}) => {
	if (!vonEigenerSeite(ereignis)) return { ok: false, fehler: 'Nicht erlaubt.' };
	await bremse();
	const r = await setzePasswort(datenVerzeichnis, datenschluessel(), { alt, neu });
	zaehleVersuch(r);
	return r;
});
ipcMain.handle('passwort:entfernen', async (ereignis, { alt } = {}) => {
	if (!vonEigenerSeite(ereignis)) return { ok: false, fehler: 'Nicht erlaubt.' };
	await bremse();
	const r = await entfernePasswort(datenVerzeichnis, datenschluessel(), { alt });
	zaehleVersuch(r);
	return r;
});

/** Nach Fehlversuchen wachsende Wartezeit (zusätzlich zu scrypt) */
let fehlversuche = 0;
const bremse = () =>
	new Promise((r) =>
		setTimeout(r, fehlversuche < 3 ? 0 : Math.min(250 * 2 ** fehlversuche, 30_000))
	);
function zaehleVersuch(ergebnis) {
	fehlversuche =
		ergebnis.ok || !/stimmt nicht|falsch/i.test(ergebnis.fehler ?? '') ? 0 : fehlversuche + 1;
}

/**
 * Entsperrfenster vor dem Start (sperre.html): Passwort eingeben, mit Wiederherstellungscode öffnen
 * oder – ohne Schlüsseldienst beim ersten Start – ein Passwort festlegen. Liefert den
 * Datenschlüssel; wird das Fenster geschlossen, endet die App.
 */
let sperrFenster = null;
function zeigeSperre(art) {
	return new Promise((fertig) => {
		const fenster = new BrowserWindow({
			width: 480,
			height: 620,
			resizable: false,
			title: 'Rechenschaft',
			autoHideMenuBar: true,
			show: false,
			webPreferences: {
				sandbox: true,
				contextIsolation: true,
				nodeIntegration: false,
				preload: join(import.meta.dirname, 'sperre-preload.cjs')
			}
		});
		sperrFenster = fenster;
		fenster.webContents.on('will-navigate', (e) => e.preventDefault());
		fenster.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
		let schluessel = null;
		let erledigt = false;
		const vonSperre = (ereignis) => ereignis.sender === fenster.webContents;
		const abmelden = () =>
			['entsperren', 'wiederherstellen', 'festlegen', 'fertig'].forEach((k) =>
				ipcMain.removeHandler(`sperre:${k}`)
			);
		const abschliessen = (s) => {
			erledigt = true;
			abmelden();
			sperrFenster = null;
			fenster.destroy();
			fertig(s);
		};
		ipcMain.handle('sperre:entsperren', async (ereignis, passwort) => {
			if (!vonSperre(ereignis)) return { ok: false };
			await bremse();
			const s = await entsperre(datenVerzeichnis, passwort);
			zaehleVersuch(s ? { ok: true } : { ok: false, fehler: 'falsch' });
			if (!s) return { ok: false, fehler: 'Das Passwort stimmt nicht.' };
			abschliessen(s);
			return { ok: true };
		});
		ipcMain.handle('sperre:wiederherstellen', async (ereignis, code) => {
			if (!vonSperre(ereignis)) return { ok: false };
			await bremse();
			const s = wiederherstellen(datenVerzeichnis, code);
			zaehleVersuch(s ? { ok: true } : { ok: false, fehler: 'falsch' });
			if (!s) return { ok: false, fehler: 'Der Code stimmt nicht.' };
			schluessel = s;
			art = 'nach-wiederherstellung';
			return { ok: true };
		});
		ipcMain.handle('sperre:festlegen', async (ereignis, passwort) => {
			if (!vonSperre(ereignis)) return { ok: false };
			if (art === 'festlegen') {
				const r = await legeMitPasswortAn(datenVerzeichnis, passwort);
				if (r.ok) schluessel = r.datenschluessel;
				return { ok: r.ok, fehler: r.fehler, wiederherstellungscode: r.wiederherstellungscode };
			}
			if (art === 'nach-wiederherstellung' && schluessel)
				return setzePasswort(datenVerzeichnis, schluessel, {
					neu: passwort,
					neuerCode: true,
					nachWiederherstellung: true
				});
			return { ok: false, fehler: 'Nicht erlaubt.' };
		});
		ipcMain.handle('sperre:fertig', (ereignis) => {
			if (vonSperre(ereignis) && schluessel) abschliessen(schluessel);
		});
		fenster.on('closed', () => {
			if (erledigt) return;
			abmelden();
			app.exit(0);
		});
		fenster.once('ready-to-show', () => fenster.show());
		fenster.loadFile(join(import.meta.dirname, 'sperre.html'), { query: { art } });
	});
}

// ------------------------------------------------------------------ App-Sperre nach Leerlauf

/**
 * Sperrt nach Leerlauf (und bei Bildschirmsperre oder Ruhezustand) die Oberfläche: alle Fenster mit
 * Inhalten ausblenden (fenster.mjs), Entsperrfenster zeigen. Nur mit Anwendungspasswort, denn damit wird entsperrt.
 * Ehrlich benannt: Der Schlüssel bleibt im Speicher, es ist eine Oberflächensperre (Plan 4.3).
 */
const SPERR_MINUTEN = [0, 5, 15, 30, 60];
/** Einstellungen der Hülle (Sperre, Update-Kanal) in daten/desktop.json */
const desktopDatei = join(datenVerzeichnis, 'desktop.json');
function leseDesktop() {
	try {
		return JSON.parse(readFileSync(desktopDatei, 'utf8'));
	} catch {
		return {};
	}
}
const schreibeDesktop = (teil) =>
	schreibeAtomar(desktopDatei, JSON.stringify({ ...leseDesktop(), ...teil }));
function sperrMinuten() {
	const m = leseDesktop().sperreMinuten;
	return SPERR_MINUTEN.includes(m) ? m : 0;
}
let gesperrt = false;
async function sperreOberflaeche() {
	// Auch ohne Hauptfenster: Ein geöffneter Beleg kann allein übrig sein
	if (gesperrt || !inhaltsfenster.anzahl() || !passwortStatus(datenVerzeichnis).gesetzt)
		return false;
	gesperrt = true;
	inhaltsfenster.verberge('sperre');
	beendenFenster?.hide();
	// Bereits gezeigte Benachrichtigungen zurückziehen – sie können Kunden oder Beträge nennen
	for (const m of offeneMeldungen) m.close();
	offeneMeldungen.clear();
	try {
		await zeigeSperre('gesperrt'); // Schließen des Entsperrfensters beendet die App
	} finally {
		gesperrt = false;
	}
	inhaltsfenster.zeige('sperre', hauptfenster);
	// Beim Beenden gesperrt: Die Inhalte bleiben verborgen, bis die Sicherung fertig oder abgebrochen ist
	beendenFenster?.show();
	(beendenFenster ?? hauptfenster)?.focus();
	return true;
}
function starteLeerlaufSperre() {
	setInterval(() => {
		const minuten = sperrMinuten();
		if (minuten && powerMonitor.getSystemIdleTime() >= minuten * 60) sperreOberflaeche();
	}, 30_000).unref?.();
	for (const ereignis of ['lock-screen', 'suspend'])
		powerMonitor.on(ereignis, () => {
			if (sperrMinuten()) sperreOberflaeche();
		});
}
ipcMain.handle('appsperre:lesen', (ereignis) =>
	vonEigenerSeite(ereignis) ? { minuten: sperrMinuten(), auswahl: SPERR_MINUTEN } : null
);
ipcMain.handle('appsperre:setzen', (ereignis, minuten) => {
	if (!vonEigenerSeite(ereignis) || !SPERR_MINUTEN.includes(minuten)) return { ok: false };
	if (minuten && !passwortStatus(datenVerzeichnis).gesetzt)
		return { ok: false, fehler: 'Die Sperre braucht ein Anwendungspasswort.' };
	schreibeDesktop({ sperreMinuten: minuten });
	return { ok: true };
});
ipcMain.handle('appsperre:jetzt', (ereignis) => {
	if (!vonEigenerSeite(ereignis)) return false;
	sperreOberflaeche();
	return passwortStatus(datenVerzeichnis).gesetzt;
});

// ------------------------------------------------------------------ Wiederherstellung aus einer Sicherung

/**
 * Der Server packt einen gesicherten Stand aus und prüft ihn (src/lib/server/wiederherstellung.ts),
 * eingetauscht wird er beim nächsten Start – alles zusammen oder gar nicht (wiederherstellung.mjs).
 */
globalThis.__rechenschaftWiederherstellen = {
	/** Vor dem Auspacken: Kann dieser Rechner den Schlüssel überhaupt aufbewahren? */
	hindernis: () =>
		schluesseldienstVorhanden()
			? null
			: 'Auf diesem System steht kein Schlüsseldienst zur Verfügung (z. B. GNOME-Schlüsselbund oder KWallet). Bitte zuerst einrichten, dann die Wiederherstellung beginnen.',
	/** Schlüssel vom Notfallblatt zum Stand legen, vormerken und neu starten */
	uebernimm: (hex, info) => {
		try {
			bereiteVor(datenVerzeichnis, {
				hex: String(hex),
				info,
				verschluessele: (text) => safeStorage.encryptString(text),
				entschluessele: (daten) => safeStorage.decryptString(daten)
			});
		} catch (e) {
			protokolliere({
				quelle: 'hauptprozess',
				meldung: `Wiederherstellung nicht vorgemerkt: ${fehlerText(e)}`
			});
			return { ok: false, fehler: e.message };
		}
		setTimeout(starteNeu, 300);
		return { ok: true };
	}
};

/**
 * Geordnet beenden (nicht app.exit): Chromium schreibt dabei „Local State“ mit dem
 * safeStorage-Schlüssel, ohne den sich ein eben abgelegter Datenschlüssel nicht mehr öffnen ließe.
 */
function starteNeu() {
	beendenVorbereitet = true; // keine Sicherung des leeren Bestands vor dem Neustart
	if (!process.env.RECHENSCHAFT_KEIN_NEUSTART) app.relaunch();
	setTimeout(() => app.exit(0), 10_000);
	app.quit();
}

async function holeSchluessel() {
	const zustand = startZustand(datenVerzeichnis);
	return zustand.art === 'bund' ? zustand.schluessel : zeigeSperre(zustand.art);
}

async function starteServer() {
	const { server, assets, mime_types } = await import(
		pathToFileURL(join(buildVerzeichnis, 'adapter-node.js')).href
	);
	const clientVerzeichnis = join(buildVerzeichnis, 'client');
	await server.init({
		env: process.env,
		read: (datei) => Readable.toWeb(createReadStream(join(clientVerzeichnis, datei)))
	});
	// Statische Dateien (/_app/…, Icons): Pfad → Datei im client-Ordner
	const statisch = new Map(assets.entries.map(([pfad, info]) => [pfad, info.file]));

	protocol.handle(SCHEMA, async (anfrage) => {
		const url = new URL(anfrage.url);
		if (url.host !== HOST) return new Response('Nicht gefunden', { status: 404 });
		const datei =
			(anfrage.method === 'GET' || anfrage.method === 'HEAD') && statisch.get(url.pathname);
		if (datei && existsSync(join(clientVerzeichnis, datei))) {
			return new Response(Readable.toWeb(createReadStream(join(clientVerzeichnis, datei))), {
				headers: { 'content-type': mime_types[extname(datei)] ?? 'application/octet-stream' }
			});
		}
		// SvelteKit bekommt die Anfrage unter INTERN (https). Für app: liefert die URL-Klasse als
		// Ursprung "null" – damit gälten relative Weiterleitungen als extern und Formulare als
		// fremd. Chromium sendet bei POST auf eigene Protokolle außerdem keinen Origin-Header.
		// app://rechenschaft ist nur aus den eigenen Fenstern erreichbar (fremde Navigation ist
		// gesperrt), deshalb wird ein fehlender oder eigener Origin auf INTERN gesetzt. Ein
		// abweichender Origin bleibt stehen und wird von SvelteKit weiterhin abgelehnt.
		const kopf = new Headers(anfrage.headers);
		const herkunft = kopf.get('origin');
		if (!herkunft || herkunft === URSPRUNG || herkunft === 'null') kopf.set('origin', INTERN);
		// Cookies: eigene (Hauptprozess) plus evtl. vom Renderer gesetzte (document.cookie)
		const cookies = [kopf.get('cookie'), keksKopf(url.pathname)].filter(Boolean).join('; ');
		if (cookies) kopf.set('cookie', cookies);
		const mitInhalt = anfrage.method !== 'GET' && anfrage.method !== 'HEAD';
		const intern = new Request(INTERN + url.pathname + url.search, {
			method: anfrage.method,
			headers: kopf,
			body: mitInhalt ? anfrage.body : undefined,
			duplex: 'half'
		});
		const antwort = await server.respond(intern, {
			platform: {},
			getClientAddress: () => '127.0.0.1'
		});
		const setCookies = antwort.headers.getSetCookie();
		merkeKekse(setCookies);
		// Absolute Weiterleitungen auf INTERN zurück auf app://rechenschaft abbilden
		const ziel = antwort.headers.get('location');
		if (!setCookies.length && !ziel?.startsWith(INTERN)) return antwort;
		const neu = new Headers(antwort.headers);
		neu.delete('set-cookie');
		if (ziel?.startsWith(INTERN)) neu.set('location', URSPRUNG + ziel.slice(INTERN.length));
		return new Response(antwort.body, {
			status: antwort.status,
			statusText: antwort.statusText,
			headers: neu
		});
	});
}

let hauptfenster = null;

/**
 * Die App braucht keine Web-Berechtigungen (Kamera, Mikrofon, Standort, Zwischenablage lesen …);
 * Systemmeldungen zeigt der Hauptprozess. Electron erlaubt ohne diese Handler fast alles.
 */
function sperreBerechtigungen(sitzung) {
	sitzung.setPermissionRequestHandler((_inhalt, _recht, antworte) => antworte(false));
	sitzung.setPermissionCheckHandler(() => false);
	sitzung.setDevicePermissionHandler(() => false);
}

/**
 * Nur eigene Seiten im Fenster, alles andere (http/https/mailto) im Standardbrowser. Gilt auch für
 * Fenster, die eine Seite öffnet (Belege, PDFs mit target="_blank") – und deren Kindfenster.
 */
function sichereNavigation(inhalt) {
	inhalt.setWindowOpenHandler(({ url }) => {
		if (istIntern(url)) return { action: 'allow' };
		oeffneExtern(url);
		return { action: 'deny' };
	});
	inhalt.on('will-navigate', (ereignis, url) => {
		if (!istIntern(url)) {
			ereignis.preventDefault();
			oeffneExtern(url);
		}
	});
	inhalt.on('will-redirect', (ereignis, url) => {
		if (!istIntern(url)) ereignis.preventDefault();
	});
	inhalt.on('did-create-window', (kind) => {
		inhaltsfenster.melde(kind);
		sichereNavigation(kind.webContents);
	});
}

function oeffneFenster(pfad = '/') {
	const fenster = new BrowserWindow({
		width: 1360,
		height: 900,
		minWidth: 380,
		show: false,
		title: 'Rechenschaft',
		autoHideMenuBar: true,
		webPreferences: {
			sandbox: true,
			contextIsolation: true,
			nodeIntegration: false,
			preload: join(import.meta.dirname, 'preload.cjs')
		}
	});
	inhaltsfenster.melde(fenster);
	sichereNavigation(fenster.webContents);
	fenster.once('ready-to-show', () => {
		fenster.show();
		if (process.env.RECHENSCHAFT_MESSEN)
			console.log(`[messung] sichtbar nach ${Math.round(performance.now() - startZeit)} ms`);
	});
	beobachteOberflaeche(fenster);
	hauptfenster = fenster;
	fenster.on('closed', () => (hauptfenster = null));
	fenster.loadURL(URSPRUNG + pfad);
}

/**
 * Systembenachrichtigungen statt Web-Push (kein Push-Dienst, keine Verbindung nach außen). Der
 * Server (src/lib/server/systemMeldung.ts) ruft das für jede neue Benachrichtigung auf; ein Klick
 * holt das Fenster nach vorn und öffnet den Eintrag.
 */
const offeneMeldungen = new Set(); // Verweis halten, sonst geht der Klick-Handler verloren
globalThis.__rechenschaftMelde = ({ titel, text, url }) => {
	if (!Notification.isSupported()) return false;
	// Gesperrt: kein Inhalt auf dem Bildschirm, Klick öffnet nur das Entsperrfenster
	const meldung = gesperrt
		? new Notification({ title: 'Rechenschaft', body: 'Neue Benachrichtigung' })
		: new Notification({ title: String(titel), body: String(text ?? '') });
	const weg = () => offeneMeldungen.delete(meldung);
	meldung.on('click', () => {
		weg();
		if (gesperrt) return;
		const ziel =
			typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') ? url : '/';
		if (!hauptfenster) return oeffneFenster(ziel);
		if (hauptfenster.isMinimized()) hauptfenster.restore();
		hauptfenster.show();
		hauptfenster.focus();
		hauptfenster.loadURL(URSPRUNG + ziel);
	});
	meldung.on('close', weg);
	offeneMeldungen.add(meldung);
	meldung.show();
	return true;
};

// Windows ordnet Taskleiste und Benachrichtigungen über die App-Kennung zu. Die Kennung des
// Installers bekommt nur das installierte Programm: Teilen Entwicklungsstart und Testläufe
// (RECHENSCHAFT_DATEN) sie, übernimmt Windows deren Symbol (Electron) auch für die installierte App.
if (process.platform === 'win32')
	app.setAppUserModelId(
		app.isPackaged && !process.env.RECHENSCHAFT_DATEN
			? 'org.rechenschaft.app'
			: 'org.rechenschaft.app.entwicklung'
	);

app.whenReady().then(async () => {
	sperreBerechtigungen(session.defaultSession);
	let wiederhergestellt = false;
	try {
		// Schlüssel vor dem Server: src/lib/server/db/index.ts öffnet die Datenbank beim Laden
		const r = uebernimm(datenVerzeichnis, (daten) => safeStorage.decryptString(daten));
		wiederhergestellt = r?.art === 'getauscht';
		if (r?.art === 'abgelehnt')
			protokolliere({
				quelle: 'hauptprozess',
				meldung: `Wiederherstellung nicht übernommen: ${r.grund}`
			});
		globalThis.__rechenschaftDbSchluessel = await holeSchluessel();
		await starteServer();
		if (wiederhergestellt) bestaetige(datenVerzeichnis);
		protokollNachStart();
	} catch (e) {
		console.error(e);
		// Der wiederhergestellte Stand öffnet sich nicht: neu starten und den bisherigen zurückholen
		if (wiederhergestellt && merkeRueckkehrVor(datenVerzeichnis, e.message)) {
			gestartet = true;
			return starteNeu();
		}
		const text =
			e instanceof SchluesselFehler || e instanceof UebernahmeFehler
				? e.message
				: `Rechenschaft konnte nicht starten.

${e.message}`;
		dialog.showErrorBox('Rechenschaft', text);
		// Geordnet beenden (nicht app.exit): Chromium schreibt dabei u. a. „Local State“ mit dem
		// safeStorage-Schlüssel – sonst passt ein eben angelegter Datenbankschlüssel beim nächsten Start nicht
		process.exitCode = 1;
		gestartet = true; // window-all-closed soll jetzt beenden
		app.quit();
		return;
	}
	oeffneFenster(wiederhergestellt ? '/einstellungen/datensicherung' : '/');
	gestartet = true;
	starteLeerlaufSperre();
	starteAktualisierung({
		app,
		ipcMain,
		autoUpdater: updaterPaket.autoUpdater,
		lese: leseDesktop,
		schreibe: schreibeDesktop,
		vonEigenerSeite,
		protokolliere,
		// „macos12“ im Paket für macOS 12 (paket-macos12.mjs), sonst leer
		paket: String(leseJson(join(import.meta.dirname, 'package.json')).sonderpaket ?? '')
	});
});
/**
 * Vor dem Beenden sichern (Plan 5.1), wenn die letzte Sicherung eines Ziels älter als eine Stunde
 * ist – mit sichtbarem Fortschritt, nie stumm. Scheitert ein Ziel oder dauert es zu lange, entscheidet
 * die Person: erneut versuchen, zurück zur App oder ohne Sicherung beenden.
 */
const SICHERUNG_BEIM_BEENDEN_MS = 15 * 60_000;
let beendenVorbereitet = false;
let beendenFenster = null;
app.on('before-quit', (ereignis) => {
	if (beendenVorbereitet || !gestartet) return;
	if (beendenFenster) {
		ereignis.preventDefault();
		beendenFenster.focus();
		return;
	}
	const sicherung = globalThis.__rechenschaftSicherungVorBeenden;
	let noetig = false;
	try {
		noetig = Boolean(sicherung?.noetig());
	} catch (e) {
		protokolliere({ quelle: 'hauptprozess', meldung: fehlerText(e) });
	}
	if (!noetig) return;
	ereignis.preventDefault();
	sichereVorBeenden(sicherung);
});

async function sichereVorBeenden(sicherung) {
	const fenster = new BrowserWindow({
		width: 480,
		height: 400,
		resizable: false,
		title: 'Rechenschaft',
		autoHideMenuBar: true,
		webPreferences: {
			sandbox: true,
			contextIsolation: true,
			nodeIntegration: false,
			preload: join(import.meta.dirname, 'beenden-preload.cjs')
		}
	});
	beendenFenster = fenster;
	inhaltsfenster.verberge('beenden');
	sperrFenster?.hide();
	fenster.webContents.on('will-navigate', (e) => e.preventDefault());
	fenster.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

	// Schließen über das X heißt wie bisher: ohne Sicherung beenden
	let waehle = () => {};
	const beiWahl = (e, wahl) => {
		if (e.sender === fenster.webContents && ['ohne', 'erneut', 'zurueck'].includes(wahl))
			waehle(wahl);
	};
	ipcMain.on('beenden:wahl', beiWahl);
	fenster.on('closed', () => waehle('ohne'));
	const zeige = (stand) => {
		if (!fenster.isDestroyed()) fenster.webContents.send('beenden:stand', stand);
	};

	let wahl;
	try {
		await fenster.loadFile(join(import.meta.dirname, 'beenden.html'));
		do {
			const naechste = new Promise((r) => (waehle = r));
			if (fenster.isDestroyed()) waehle('ohne');
			zeige({ art: 'laeuft' });
			let uhr;
			const ergebnis = await Promise.race([
				sicherung.starte().then(
					(r) => ({
						fehler: r.ziele.filter((z) => !z.ok).map((z) => ({ name: z.name, meldung: z.meldung }))
					}),
					(e) => {
						protokolliere({ quelle: 'hauptprozess', meldung: fehlerText(e) });
						return { fehler: [{ name: 'Sicherung', meldung: e.message }] };
					}
				),
				naechste.then((w) => ({ wahl: w })),
				new Promise((r) => {
					uhr = setTimeout(() => r({ zeitlimit: true, fehler: [] }), SICHERUNG_BEIM_BEENDEN_MS);
				})
			]);
			clearTimeout(uhr);
			wahl = ergebnis.wahl;
			if (wahl || (!ergebnis.zeitlimit && !ergebnis.fehler.length)) break;
			if (ergebnis.zeitlimit)
				protokolliere({
					quelle: 'hauptprozess',
					meldung: 'Sicherung vor dem Beenden: Zeitlimit erreicht'
				});
			zeige({ art: 'fehler', fehler: ergebnis.fehler, zeitlimit: Boolean(ergebnis.zeitlimit) });
			wahl = await naechste;
		} while (wahl === 'erneut');
	} catch (e) {
		// Das Fenster selbst streikt: nicht hängen bleiben, sondern zurück in die App
		protokolliere({ quelle: 'hauptprozess', meldung: fehlerText(e) });
		wahl = 'zurueck';
	}
	ipcMain.off('beenden:wahl', beiWahl);
	if (wahl === 'zurueck') {
		// Erst die App zeigen, dann den Dialog schließen – sonst gilt „alle Fenster zu“
		// (gesperrt: nur das Entsperrfenster, die Inhalte bleiben verborgen)
		inhaltsfenster.zeige('beenden', hauptfenster);
		sperrFenster?.show();
		if (!inhaltsfenster.anzahl()) oeffneFenster('/');
		beendenFenster = null;
		if (!fenster.isDestroyed()) fenster.destroy();
		return;
	}
	beendenVorbereitet = true;
	beendenFenster = null;
	if (!fenster.isDestroyed()) fenster.destroy();
	app.quit();
}

// Während des Starts (Entsperrfenster zu, Hauptfenster noch nicht offen) nicht beenden
let gestartet = false;
app.on('window-all-closed', () => {
	if (gestartet) app.quit();
});
