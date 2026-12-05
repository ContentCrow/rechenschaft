import { cpSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
const WURZEL = resolve(import.meta.dirname, '../..');
const AUSGABE = join(import.meta.dirname, 'ausgabe');
const require = createRequire(join(WURZEL, 'package.json'));
const { _electron } = require('playwright-core');
const env = Object.fromEntries(
	Object.entries(process.env).filter(([k]) => k !== 'ELECTRON_RUN_AS_NODE')
);
for (let lauf = 1; lauf <= 3; lauf++) {
	const daten = join(AUSGABE, `start${lauf}`);
	rmSync(daten, { recursive: true, force: true });
	cpSync(join(AUSGABE, 'basis'), daten, { recursive: true });
	const t0 = performance.now();
	const app = await _electron.launch({
		executablePath: join(WURZEL, 'desktop/paket/win-unpacked/Rechenschaft.exe'),
		env: { ...env, RECHENSCHAFT_DATEN: daten }
	});
	const f = await app.firstWindow();
	await f.waitForSelector('input[name=email], nav', { timeout: 30000 });
	const ms = Math.round(performance.now() - t0);
	const speicher = await app.evaluate(async ({ app }) => {
		const m = app.getAppMetrics();
		return Math.round(m.reduce((s, p) => s + p.memory.workingSetSize, 0) / 1024);
	});
	console.log(
		`Lauf ${lauf}: Anmeldeseite bedienbar nach ${ms} ms, Arbeitsspeicher aller Prozesse ${speicher} MB`
	);
	await app.close();
}
