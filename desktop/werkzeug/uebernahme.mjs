// Umzug Ende zu Ende (Plan S3): leere Desktop-App → Einrichtung ohne Anmeldung → Übernahme des
// Datenordners der Server-Version (ausgabe/basis, wie von Docker) → Daten da, Dateien
// verschlüsselt, Quelle unverändert, zweite Übernahme abgelehnt.
// Voraussetzung: node testbasis.mjs. Mit GEPACKT=1 gegen paket/win-unpacked.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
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

// Quelle: Kopie des Testbestands ohne -shm – so fällt jedes Schreiben (auch ein neu aufgebauter
// WAL-Index) als Veränderung auf
const quelle = join(AUSGABE, 'uebernahme-quelle');
rmSync(quelle, { recursive: true, force: true });
cpSync(join(AUSGABE, 'basis'), quelle, { recursive: true });
rmSync(join(quelle, 'rechenschaft.db-shm'), { force: true });
const daten = join(AUSGABE, 'uebernahme');
rmSync(daten, { recursive: true, force: true });

let fehler = 0;
function pruefe(bedingung, text) {
	console.log(`${bedingung ? 'OK    ' : 'FEHLER'} ${text}`);
	if (!bedingung) fehler++;
}

const programm = holeProgramm(Boolean(process.env.GEPACKT));

/** Prüfsummen aller Dateien eines Ordners (relativer Name → SHA-256) */
function ordnerHash(ordner) {
	const h = {};
	const lauf = (o) => {
		for (const e of readdirSync(o).sort()) {
			const p = join(o, e);
			if (statSync(p).isDirectory()) lauf(p);
			else h[p.slice(ordner.length)] = createHash('sha256').update(readFileSync(p)).digest('hex');
		}
	};
	lauf(ordner);
	return h;
}
const geaendert = (a, b) =>
	[...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);

const anfrage = (f, pfad, felder) =>
	f.evaluate(
		async ({ pfad, felder }) => {
			const a = await fetch(
				pfad,
				felder ? { method: 'POST', body: new URLSearchParams(felder) } : {}
			);
			return { status: a.status, inhalt: await a.text() };
		},
		{ pfad, felder }
	);

const vorher = ordnerHash(quelle);
const app = await _electron.launch({ ...programm, env: { ...env, RECHENSCHAFT_DATEN: daten } });
try {
	const f = await app.firstWindow();
	await f.waitForURL(/^app:\/\/rechenschaft\//);
	await f.waitForLoadState('load');
	pruefe(f.url().endsWith('/einrichtung'), `leere App startet mit der Einrichtung (${f.url()})`);
	pruefe(
		(await f.locator('input[name=passwort]').count()) === 0,
		'Einrichtung ohne Anmeldepasswort'
	);

	await f.fill('input[name=firmenname]', 'Beispiel GmbH');
	await f.fill('input[name=email]', 'erika@example.org');
	await f.fill('input[name=kleinunternehmerSeit]', '2024-01-01');
	await Promise.all([
		f.waitForURL(/\/willkommen$/, { timeout: 15000 }),
		f.getByRole('button', { name: 'Einrichten' }).click()
	]);
	pruefe(true, 'eingerichtet, weiter zur Willkommensseite');
	await f.getByText('Von der bisherigen Rechenschaft übernehmen').waitFor({ timeout: 10000 });
	pruefe(true, 'Willkommen bietet die Übernahme der Server-Version an');

	const pruefung = JSON.parse(
		(await anfrage(f, '/willkommen?/ordnerPruefen', { pfad: quelle })).inhalt
	);
	pruefe(
		pruefung.type === 'success' && /Rechnungen|rechnungen/.test(pruefung.data),
		'Datenordner geprüft'
	);
	const ueber = JSON.parse(
		(await anfrage(f, '/willkommen?/ordnerUebernehmen', { pfad: quelle })).inhalt
	);
	pruefe(
		ueber.type === 'redirect' && ueber.location === '/?importiert=1',
		`übernommen (${JSON.stringify(ueber).slice(0, 160)})`
	);

	const liste = (await anfrage(f, '/rechnungen')).inhalt;
	// Server-HTML: resolve() liefert relative Pfade („./rechnungen/12“)
	const anzahl = (liste.match(/href="(?:\.\.?)?\/rechnungen\/\d+"/g) ?? []).length;
	pruefe(anzahl > 0, `Rechnungen in der App (${anzahl} Verweise)`);
	const zweit = JSON.parse(
		(await anfrage(f, '/willkommen?/ordnerUebernehmen', { pfad: quelle })).inhalt
	);
	pruefe(
		zweit.type !== 'redirect' || zweit.location !== '/?importiert=1',
		'zweite Übernahme nicht möglich'
	);
} finally {
	await app.close();
}

const abgelegt = [];
const sammle = (o) => {
	if (!existsSync(o)) return;
	for (const e of readdirSync(o)) {
		const p = join(o, e);
		if (statSync(p).isDirectory()) sammle(p);
		else abgelegt.push(p);
	}
};
sammle(join(daten, 'dateien'));
pruefe(
	abgelegt.length > 0 &&
		abgelegt.every((d) => readFileSync(d).subarray(0, 8).toString('latin1') === 'RSDATEI1'),
	`übernommene Dateien verschlüsselt (${abgelegt.length})`
);
pruefe(
	readFileSync(join(daten, 'rechenschaft.db')).subarray(0, 15).toString('latin1') !==
		'SQLite format 3',
	'Datenbank verschlüsselt'
);
pruefe(
	!existsSync(join(daten, 'uebernahme-tmp')) ||
		readdirSync(join(daten, 'uebernahme-tmp')).length === 0,
	'keine Arbeitskopie zurückgeblieben'
);
const anders = geaendert(vorher, ordnerHash(quelle));
pruefe(
	anders.length === 0,
	`Quellordner unverändert${anders.length ? ': ' + anders.join(', ') : ''}`
);

console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen.` : '\nAlle Prüfungen bestanden.');
process.exit(fehler ? 1 : 0);
