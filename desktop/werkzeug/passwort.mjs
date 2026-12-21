// Anwendungspasswort Ende zu Ende: festlegen → Neustart mit Sperre (falsch, richtig) →
// Wiederherstellungscode → ändern → entfernen. Läuft mit Electron und desktop/app (npm start),
// mit GEPACKT=1 gegen paket/win-unpacked.
// Voraussetzung: node testbasis.mjs
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { programm as holeProgramm } from './programm.mjs';

const WURZEL = resolve(import.meta.dirname, '../..');
const AUSGABE = join(import.meta.dirname, 'ausgabe');
const require = createRequire(join(WURZEL, 'package.json'));
const { _electron } = require('playwright-core');
const env = Object.fromEntries(
	Object.entries(process.env).filter(([k]) => k !== 'ELECTRON_RUN_AS_NODE')
);

const daten = join(AUSGABE, 'passwort');
rmSync(daten, { recursive: true, force: true });
cpSync(join(AUSGABE, 'basis'), daten, { recursive: true });

let fehler = 0;
function pruefe(bedingung, text) {
	console.log(`${bedingung ? 'OK    ' : 'FEHLER'} ${text}`);
	if (!bedingung) fehler++;
}

// GEPACKT=1: das gepackte Programm (paket/win-unpacked) statt Electron mit desktop/app
const programm = holeProgramm(Boolean(process.env.GEPACKT));
const starte = () => _electron.launch({ ...programm, env: { ...env, RECHENSCHAFT_DATEN: daten } });

/** Wartet auf das Hauptfenster (app://) – nach dem Entsperren öffnet es sich neu */
async function hauptfenster(app) {
	const da = app.windows().find((w) => w.url().startsWith('app://'));
	const f =
		da ??
		(await app.waitForEvent('window', {
			predicate: (w) => w.url().startsWith('app://'),
			timeout: 30000
		}));
	await f.waitForLoadState('load');
	return f;
}

const bruecke = (f, aufruf, ...args) =>
	f.evaluate(
		([aufruf, args]) => window.rechenschaftDesktop.passwort[aufruf](...args),
		[aufruf, args]
	);

// ------------------------------------------------------------------ 0. Unlesbarer Schlüssel ohne Daten
// Wie nach einem abgebrochenen ersten Start: schluessel.bin passt nicht (mehr) zum safeStorage, aber es
// gibt noch keine verschlüsselte Datenbank – die App legt einen neuen Schlüssel an statt abzubrechen.
writeFileSync(join(daten, 'schluessel.bin'), Buffer.from('unlesbar, wie aus einem anderen Profil'));

// ------------------------------------------------------------------ 1. Ohne Passwort, dann festlegen
let code;
{
	const app = await starte();
	const f = await hauptfenster(app);
	pruefe(f.url().startsWith('app://'), 'Start ohne Passwort öffnet direkt die App');

	await f.goto('app://rechenschaft/einstellungen/konto');
	await f.getByRole('heading', { name: 'Anwendungspasswort' }).waitFor({ timeout: 10000 });
	pruefe(true, 'Abschnitt „Anwendungspasswort“ in Konto & Daten sichtbar');

	pruefe((await bruecke(f, 'status')).gesetzt === false, 'Status: kein Passwort');
	const kurz = await bruecke(f, 'setzen', '', 'kurz');
	pruefe(!kurz.ok && /mindestens/.test(kurz.fehler), 'zu kurzes Passwort abgelehnt');

	// Über die Oberfläche festlegen
	await f.getByRole('button', { name: 'Passwort festlegen …' }).click();
	await f.getByLabel('Neues Passwort (mindestens').fill('Erstes-Passwort-1');
	await f.getByLabel('Neues Passwort wiederholen').fill('Erstes-Passwort-1');
	await f.getByRole('button', { name: 'Passwort festlegen', exact: true }).click();
	const codeFeld = f.locator('p.font-mono');
	await codeFeld.waitFor({ timeout: 15000 }).catch(async (e) => {
		console.log(await f.locator('section', { hasText: 'Anwendungspasswort' }).first().innerText());
		await f.screenshot({ path: join(AUSGABE, 'passwort-fehler.png') });
		throw e;
	});
	code = (await codeFeld.textContent()).trim();
	pruefe(
		/^([A-Z2-9]{4}-){7}[A-Z2-9]{4}$/.test(code),
		`Wiederherstellungscode angezeigt (${code.slice(0, 4)}-…)`
	);
	pruefe(await f.getByRole('button', { name: 'Fertig' }).isDisabled(), '„Fertig“ erst nach Haken');
	pruefe(
		existsSync(join(daten, 'passwort.json')) && !existsSync(join(daten, 'schluessel.bin')),
		'passwort.json statt schluessel.bin'
	);
	const datei = readFileSync(join(daten, 'passwort.json'), 'utf8');
	pruefe(
		!datei.includes('Erstes-Passwort') && JSON.parse(datei).kdf.name === 'scrypt',
		'Datei enthält kein Passwort, scrypt'
	);
	await app.close();
}

// ------------------------------------------------------------------ 2. Neustart: Sperre
{
	const app = await starte();
	const sperre = await app.firstWindow();
	await sperre.waitForLoadState('load');
	pruefe(
		sperre.url().startsWith('file:') && sperre.url().includes('sperre.html'),
		'Neustart zeigt das Entsperrfenster'
	);
	pruefe(
		!app.windows().some((w) => w.url().startsWith('app://')),
		'App bleibt bis zum Entsperren zu'
	);
	await sperre.fill('#passwort', 'Falsches-Passwort');
	await sperre.press('#passwort', 'Enter');
	await sperre
		.locator('#eingeben .fehler', { hasText: 'stimmt nicht' })
		.waitFor({ timeout: 15000 });
	pruefe(true, 'falsches Passwort abgewiesen');
	await sperre.fill('#passwort', 'Erstes-Passwort-1');
	await sperre.press('#passwort', 'Enter');
	const f = await hauptfenster(app);
	await f.goto('app://rechenschaft/rechnungen');
	pruefe(
		(await f.textContent('body')).includes('Rechnungen') && f.url().endsWith('/rechnungen'),
		'nach Entsperren: Daten lesbar'
	);

	// App-Sperre nach Leerlauf (Oberflächensperre)
	const sperrBruecke = (aufruf, ...args) =>
		f.evaluate(
			([aufruf, args]) => window.rechenschaftDesktop.appSperre[aufruf](...args),
			[aufruf, args]
		);
	pruefe((await sperrBruecke('lesen')).minuten === 0, 'App-Sperre anfangs aus');
	pruefe(!(await sperrBruecke('setzen', 7)).ok, 'App-Sperre: ungültige Minutenzahl abgelehnt');
	pruefe(
		(await sperrBruecke('setzen', 5)).ok && (await sperrBruecke('lesen')).minuten === 5,
		'App-Sperre auf 5 Minuten'
	);
	// macOS: Animationen beim Minimieren brauchen einen Moment. Bis dahin müssen die Fenster durchsichtig sein
	const nichtsZuSehen = async () => {
		const deckkraft = await app.evaluate(({ BrowserWindow }) =>
			BrowserWindow.getAllWindows()
				.filter((w) => w.webContents.getURL().startsWith('app://'))
				.map((w) => w.getOpacity())
		);
		if (process.platform === 'darwin' && deckkraft.some((d) => d > 0)) return false;
		for (let i = 0; i < 30 && (await sichtbar()).some((v) => v); i++)
			await new Promise((r) => setTimeout(r, 100));
		// und es bleibt dabei
		await new Promise((r) => setTimeout(r, 1000));
		return (await sichtbar()).length === 2 && (await sichtbar()).every((v) => !v);
	};
	const sichtbar = () =>
		app.evaluate(({ BrowserWindow }) =>
			BrowserWindow.getAllWindows()
				.filter((w) => w.webContents.getURL().startsWith('app://'))
				.map((w) => w.isVisible())
		);
	// Ein zweites Inhaltsfenster, minimiert: darf während der Sperre nicht erreichbar sein
	const [zweites] = await Promise.all([
		app.waitForEvent('window', { timeout: 15000 }),
		f.evaluate(() => void window.open('/kunden', '_blank'))
	]);
	await zweites.waitForURL(/\/kunden$/);
	await app.evaluate(({ BrowserWindow }) => {
		BrowserWindow.getAllWindows()
			.find((w) => w.webContents.getURL().endsWith('/kunden'))
			?.minimize();
	});
	const [gesperrt] = await Promise.all([
		app.waitForEvent('window', {
			predicate: (w) => w.url().includes('sperre.html'),
			timeout: 15000
		}),
		sperrBruecke('jetzt')
	]);
	await gesperrt.waitForLoadState('load');
	pruefe(
		await nichtsZuSehen(),
		'„Jetzt sperren“ blendet die App aus und zeigt das Entsperrfenster'
	);
	await gesperrt.fill('#passwort', 'Falsches-Passwort');
	await gesperrt.press('#passwort', 'Enter');
	await gesperrt
		.locator('#eingeben .fehler', { hasText: 'stimmt nicht' })
		.waitFor({ timeout: 15000 });
	pruefe(await nichtsZuSehen(), 'App-Sperre: falsches Passwort lässt sie zu');
	// Fenster von außen zurückholen: Dock/Taskleiste und zweiter Programmstart
	await app.evaluate(({ app, BrowserWindow }) => {
		app.emit('second-instance');
		for (const w of BrowserWindow.getAllWindows())
			if (w.webContents.getURL().startsWith('app://')) {
				w.restore();
				w.show();
			}
	});
	pruefe(await nichtsZuSehen(), 'App-Sperre: beide Inhaltsfenster lassen sich nicht zurückholen');
	await gesperrt.fill('#passwort', 'Erstes-Passwort-1');
	await Promise.all([
		gesperrt.waitForEvent('close', { timeout: 15000 }),
		gesperrt.press('#passwort', 'Enter')
	]);
	pruefe(
		(await sichtbar()).some((v) => v) && f.url().endsWith('/rechnungen'),
		'App-Sperre: Passwort zeigt die App wieder (gleiche Seite)'
	);
	await app.close();
}

// ------------------------------------------------------------------ 3. Passwort vergessen: Code
{
	const app = await starte();
	const sperre = await app.firstWindow();
	await sperre.waitForLoadState('load');
	await sperre.getByRole('button', { name: 'Passwort vergessen?' }).click();
	await sperre.fill('#code', 'AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH');
	await sperre.press('#code', 'Enter');
	await sperre
		.locator('#wiederherstellen .fehler', { hasText: 'stimmt nicht' })
		.waitFor({ timeout: 15000 });
	pruefe(true, 'falscher Code abgewiesen');
	await sperre.fill('#code', code.toLowerCase().replace(/-/g, ' '));
	await sperre.press('#code', 'Enter');
	await sperre.locator('#festlegen').waitFor({ state: 'visible', timeout: 15000 });
	await sperre.fill('#neu', 'Zweites-Passwort-2');
	await sperre.fill('#neu2', 'Zweites-Passwort-2');
	await sperre.press('#neu2', 'Enter');
	await sperre.locator('#code-zeigen').waitFor({ state: 'visible', timeout: 15000 });
	const neuerCode = (await sperre.textContent('#code-text')).trim();
	pruefe(neuerCode !== code, 'nach Wiederherstellung: neuer Code');
	await sperre.check('#notiert');
	await sperre.click('#code-zeigen .primaer');
	const f = await hauptfenster(app);
	pruefe(f.url().startsWith('app://'), 'mit Code geöffnet und neues Passwort festgelegt');

	// 4. Ändern und Entfernen (Bridge, wie die Oberfläche)
	await f.goto('app://rechenschaft/');
	const falsch = await bruecke(f, 'setzen', 'Erstes-Passwort-1', 'Drittes-Passwort-3');
	pruefe(!falsch.ok, 'altes Passwort nach Wiederherstellung ungültig');
	const geaendert = await bruecke(f, 'setzen', 'Zweites-Passwort-2', 'Drittes-Passwort-3');
	pruefe(geaendert.ok && !geaendert.wiederherstellungscode, 'Passwort geändert, Code bleibt');
	await app.close();
}
{
	const app = await starte();
	const sperre = await app.firstWindow();
	await sperre.fill('#passwort', 'Drittes-Passwort-3');
	await sperre.press('#passwort', 'Enter');
	const f = await hauptfenster(app);
	pruefe(true, 'geändertes Passwort öffnet die App');
	const entfernt = await bruecke(f, 'entfernen', 'Drittes-Passwort-3');
	pruefe(entfernt.ok, 'Passwort entfernt');
	const ohne = await f.evaluate(() => window.rechenschaftDesktop.appSperre.setzen(15));
	pruefe(
		!ohne.ok && /Anwendungspasswort/.test(ohne.fehler),
		'App-Sperre ohne Passwort nicht einschaltbar'
	);
	pruefe(
		existsSync(join(daten, 'schluessel.bin')) && !existsSync(join(daten, 'passwort.json')),
		'schluessel.bin statt passwort.json'
	);
	await app.close();
}
{
	const app = await starte();
	const f = await hauptfenster(app);
	pruefe(f.url().startsWith('app://'), 'ohne Passwort wieder direkter Start');
	await app.close();
}

console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen.` : '\nAlle Prüfungen bestanden.');
process.exit(fehler ? 1 : 0);
