// „Fehler melden“ und „Funktion vorschlagen“ Ende zu Ende (ADR 0010): Ein Fehler der Oberfläche
// landet im Fehlerprotokoll, die Vorschau zeigt ihn anonymisiert, das Senden erreicht einen
// Empfänger (hier ein lokaler Ersatz für rechenschaft.org) ohne Namen, Firma, Kunden oder
// Benutzernamen; Vorschläge ohne System und Protokoll; bei Fehlschlag gibt es die Datei.
// Läuft mit Electron und desktop/app, mit GEPACKT=1 gegen paket/win-unpacked.
// Voraussetzung: node testbasis.mjs
import { cpSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { hostname, userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import { programm as holeProgramm } from './programm.mjs';

const WURZEL = resolve(import.meta.dirname, '../..');
const AUSGABE = join(import.meta.dirname, 'ausgabe');
const require = createRequire(join(WURZEL, 'package.json'));
const { _electron } = require('playwright-core');
const env = Object.fromEntries(
	Object.entries(process.env).filter(([k]) => k !== 'ELECTRON_RUN_AS_NODE')
);
env.RECHENSCHAFT_KEINE_UPDATES = '1';

// Aus testbasis.mjs (Einrichtung) und den Beispieldaten – darf nie gesendet werden
const GEHEIM = [
	'Beispiel GmbH',
	'Erika Muster',
	'erika@example.org',
	'Grünwerk Gartenbau GmbH',
	userInfo().username,
	hostname()
];

let fehler = 0;
function pruefe(bedingung, text) {
	console.log(`${bedingung ? 'OK    ' : 'FEHLER'} ${text}`);
	if (!bedingung) fehler++;
}

// Ersatz für rechenschaft.org/api/rueckmeldung.php
const empfangen = [];
let antwortStatus = 200;
const empfaenger = createServer((anfrage, antwort) => {
	let inhalt = '';
	anfrage.on('data', (t) => (inhalt += t));
	anfrage.on('end', () => {
		empfangen.push({ kopf: anfrage.headers, meldung: JSON.parse(inhalt) });
		antwort.writeHead(antwortStatus, { 'content-type': 'application/json' });
		antwort.end(
			JSON.stringify(antwortStatus === 200 ? { ok: true } : { ok: false, fehler: 'Testausfall.' })
		);
	});
});
await new Promise((fertig) => empfaenger.listen(0, '127.0.0.1', fertig));
env.RECHENSCHAFT_RUECKMELDUNG_URL = `http://127.0.0.1:${empfaenger.address().port}/api/rueckmeldung.php`;

const daten = join(AUSGABE, 'rueckmeldung');
rmSync(daten, { recursive: true, force: true });
rmSync(`${daten}-profil`, { recursive: true, force: true });
cpSync(join(AUSGABE, 'basis'), daten, { recursive: true });

const app = await _electron.launch({
	...holeProgramm(Boolean(process.env.GEPACKT)),
	env: { ...env, RECHENSCHAFT_DATEN: daten }
});
try {
	const f = await app.firstWindow();
	await f.waitForURL(/^app:\/\/rechenschaft\//);
	await f.waitForLoadState('load');

	// Fehler in der Oberfläche, mit Firmen- und Kundennamen im Text
	await f.evaluate(() =>
		setTimeout(() => {
			throw new Error('Abnahmefehler bei Beispiel GmbH für Grünwerk Gartenbau GmbH');
		})
	);
	await f.waitForTimeout(500);

	// Seitenleiste führt zur Rückmeldung
	await f.click('nav a[href="/rueckmeldung?art=fehler"]');
	await f.waitForURL(/\/rueckmeldung\?art=fehler/);
	const vorschau = await f.locator('details pre').textContent();
	pruefe(
		vorschau.includes('Abnahmefehler bei ‹Firma› für ‹Kunde›'),
		'Vorschau zeigt den Fehler anonymisiert'
	);
	pruefe(/oberflaeche {2}\//.test(vorschau), 'Quelle und Pfad stehen im Protokoll');
	pruefe(
		!GEHEIM.some((g) => vorschau.includes(g)),
		'Vorschau ohne Namen, Firma, Kunde, Benutzername'
	);
	await f.locator('summary:has-text("Protokoll und Systemdaten")').click();
	await f.screenshot({ path: join(AUSGABE, 'rueckmeldung-seite.png'), fullPage: true });
	const system = await f.locator('details dl').textContent();
	pruefe(/Betriebssystem/.test(system) && /Electron/.test(system), 'Vorschau zeigt Systemdaten');

	// Fehlermeldung senden
	await f.fill('textarea[name=text]', 'Nach dem Öffnen von Beispiel GmbH kommt ein Fehler.');
	await f.fill('textarea[name=kontext]', 'Kunde Grünwerk Gartenbau GmbH geöffnet');
	await f.fill('input[name=kontakt]', 'rueckfrage@example.org');
	// Der eigene Text ist vor dem Senden so zu sehen, wie er hinausgeht
	await f.locator('summary:has-text("Meinen Text")').click();
	await f
		.locator('details p:has-text("Nach dem Öffnen von ‹Firma› kommt ein Fehler.")')
		.waitFor({ timeout: 10000 });
	pruefe(
		await f.locator('details p:has-text("Kunde ‹Kunde› geöffnet")').isVisible(),
		'Vorschau zeigt den eigenen Text nach dem Filter'
	);
	await f.click('button:has-text("Fehlermeldung senden")');
	await f.locator('text=Danke, wir haben es angenommen').waitFor({ timeout: 30000 });
	const m1 = empfangen.at(-1)?.meldung;
	pruefe(m1?.art === 'fehler' && m1.format === 1, 'Fehlermeldung empfangen');
	pruefe(
		m1?.text === 'Nach dem Öffnen von ‹Firma› kommt ein Fehler.',
		`eigener Text anonymisiert (${m1?.text})`
	);
	pruefe(m1?.kontakt === 'rueckfrage@example.org', 'Adresse für Rückfragen bleibt');
	pruefe(
		m1?.protokoll?.includes('Abnahmefehler') && m1.system?.Betriebssystem,
		'mit Protokoll und Systemdaten'
	);
	const roh = JSON.stringify(m1);
	pruefe(
		!GEHEIM.some((g) => roh.includes(g)),
		'gesendet ohne Namen, Firma, Kunde, Benutzername, Rechnername'
	);
	pruefe(!empfangen.at(-1).kopf.cookie, 'keine Cookies an den Empfänger');
	// rueckmeldung.php lässt Anfragen mit Origin nur von der eigenen Website zu
	const herkunft = empfangen.at(-1).kopf.origin;
	pruefe(
		!herkunft || herkunft === 'https://rechenschaft.org',
		`kein fremder Origin-Kopf (${herkunft ?? 'keiner'})`
	);
	pruefe(/json/.test(empfangen.at(-1).kopf['content-type']), 'als JSON gesendet');

	// Vorschlag: ohne System und Protokoll
	await f.goto('app://rechenschaft/rueckmeldung?art=vorschlag');
	await f.fill('textarea[name=text]', 'Wiederkehrende Rechnungen jeden Monat');
	await f.click('button:has-text("Vorschlag senden")');
	await f.locator('text=Danke, wir haben es angenommen').waitFor({ timeout: 30000 });
	const m2 = empfangen.at(-1)?.meldung;
	pruefe(
		m2?.art === 'vorschlag' && !m2.system && !m2.protokoll,
		'Vorschlag ohne System und Protokoll'
	);

	// Empfang gestört: Hinweis und Datei zum Selbstversenden
	antwortStatus = 503;
	await f.goto('app://rechenschaft/rueckmeldung?art=fehler');
	await f.fill('textarea[name=text]', 'Beispiel GmbH: noch ein Fehler');
	await f.click('button:has-text("Fehlermeldung senden")');
	await f.locator('text=Nicht gesendet').waitFor({ timeout: 30000 });
	pruefe(
		await f.locator('button:has-text("Als Datei speichern")').isVisible(),
		'Fehlschlag bietet die Datei an'
	);
	pruefe(
		(await f.locator('textarea[name=text]').inputValue()).includes('noch ein Fehler'),
		'Eingabe bleibt stehen'
	);
	const datei = await f.evaluate(async () => {
		const a = await fetch('/rueckmeldung/datei', {
			method: 'POST',
			body: new URLSearchParams({
				art: 'fehler',
				text: 'Beispiel GmbH: noch ein Fehler',
				mitDaten: 'on'
			})
		});
		return { status: a.status, name: a.headers.get('content-disposition'), text: await a.text() };
	});
	pruefe(
		datei.status === 200 && /attachment; filename="Rechenschaft_Fehlermeldung_/.test(datei.name),
		'Datei als Download'
	);
	pruefe(
		datei.text.includes('‹Firma›: noch ein Fehler') && datei.text.includes('Fehlerprotokoll'),
		'Datei mit Text und Protokoll'
	);
	pruefe(!GEHEIM.some((g) => datei.text.includes(g)), 'Datei ohne persönliche Angaben');
} finally {
	await app.close();
	empfaenger.close();
	// Zum Ansehen: was beim Projekt ankommt
	writeFileSync(
		join(AUSGABE, 'rueckmeldung-empfangen.json'),
		JSON.stringify(
			empfangen.map((e) => e.meldung),
			null,
			2
		)
	);
}

console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen.` : '\nRückmeldung bestanden.');
process.exit(fehler ? 1 : 0);
