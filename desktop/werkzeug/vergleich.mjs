// PDF-Vergleich: heutiger Weg (Server + playwright/Edge) gegen Electron-Hülle (printToPDF).
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const WURZEL = resolve(import.meta.dirname, '../..');
const AUSGABE = join(import.meta.dirname, 'ausgabe');
const require = createRequire(join(WURZEL, 'package.json'));
const { _electron } = require('playwright-core');
const HIER = AUSGABE;
const IDS = [1, 14, 9, 15];
const LOGIN = { email: 'demo@example.org', passwort: 'Demo-Passwort-123!' };

function kopie(name) {
	const z = join(HIER, name);
	rmSync(z, { recursive: true, force: true });
	cpSync(join(HIER, 'basis'), z, { recursive: true });
	return z;
}
mkdirSync(join(HIER, 'pdf'), { recursive: true });

// ---------------------------------------------------------------- A: Server + playwright (Edge)
{
	const daten = kopie('ref');
	const PORT = 3912;
	const BASIS = `http://127.0.0.1:${PORT}`;
	const server = spawn(process.execPath, ['build/index.js'], {
		cwd: WURZEL,
		env: {
			...process.env,
			DATABASE_URL: join(daten, 'rechenschaft.db'),
			PORT: String(PORT),
			HOST: '127.0.0.1',
			INTERNE_URL: BASIS
		},
		stdio: ['ignore', 'ignore', 'inherit']
	});
	for (let i = 0; i < 60; i++) {
		try {
			if ((await fetch(`${BASIS}/gesund`)).ok) break;
		} catch {
			// Server startet noch
		}
		await new Promise((r) => setTimeout(r, 250));
	}
	let cookie = '';
	const anfrage = (methode, pfad, body) =>
		new Promise((ok, fehler) => {
			const req = http.request(
				BASIS + pfad,
				{
					method: methode,
					headers: {
						...(body
							? {
									'content-type': 'application/x-www-form-urlencoded',
									'content-length': Buffer.byteLength(body)
								}
							: {}),
						origin: BASIS.replace('http:', 'https:'),
						cookie
					}
				},
				(res) => {
					const teile = [];
					res.on('data', (d) => teile.push(d));
					res.on('end', () => {
						const neu = (res.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]);
						if (neu.length) cookie = [...cookie.split('; ').filter(Boolean), ...neu].join('; ');
						ok({
							status: res.statusCode,
							typ: res.headers['content-type'],
							daten: Buffer.concat(teile)
						});
					});
				}
			);
			req.on('error', fehler);
			req.end(body);
		});
	try {
		const l = await anfrage('POST', '/login', new URLSearchParams(LOGIN).toString());
		console.log('A Login:', l.status);
		for (const id of IDS) {
			const t0 = performance.now();
			const r = await anfrage('GET', `/rechnungen/${id}/pdf`);
			console.log(
				`A Rechnung ${id}: ${r.status} ${r.typ} ${r.daten.length} B in ${Math.round(performance.now() - t0)} ms`
			);
			if (r.typ?.includes('pdf')) writeFileSync(join(HIER, 'pdf', `a-${id}.pdf`), r.daten);
		}
	} finally {
		server.kill();
	}
}

// ---------------------------------------------------------------- B: Electron (printToPDF)
{
	const daten = kopie('el');
	const t0 = performance.now();
	const appProzess = await _electron.launch({
		args: [join(WURZEL, 'desktop')],
		cwd: join(WURZEL, 'desktop'),
		executablePath: join(WURZEL, 'desktop/node_modules/electron/dist/electron.exe'),
		env: {
			...Object.fromEntries(
				Object.entries(process.env).filter(([k]) => k !== 'ELECTRON_RUN_AS_NODE')
			),
			RECHENSCHAFT_DATEN: daten,
			RECHENSCHAFT_MESSEN: '1'
		}
	});
	appProzess.process().stdout.on('data', (d) => process.stdout.write(`B stdout: ${d}`));
	const fenster = await appProzess.firstWindow();
	await fenster.waitForLoadState('load');
	console.log(
		`B erstes Fenster geladen nach ${Math.round(performance.now() - t0)} ms: ${fenster.url()}`
	);
	try {
		await fenster.goto('app://rechenschaft/login');
		await fenster.fill('input[name=email]', LOGIN.email);
		await fenster.fill('input[name=passwort]', LOGIN.passwort);
		await Promise.all([
			fenster.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 }),
			fenster.press('input[name=passwort]', 'Enter')
		]);
		console.log('B nach Login:', fenster.url());
		for (const id of IDS) {
			const t1 = performance.now();
			const r = await fenster.evaluate(async (pfad) => {
				const a = await fetch(pfad);
				const b = new Uint8Array(await a.arrayBuffer());
				let s = '';
				for (let i = 0; i < b.length; i += 0x8000)
					s += String.fromCharCode(...b.subarray(i, i + 0x8000));
				return { status: a.status, typ: a.headers.get('content-type'), b64: btoa(s) };
			}, `/rechnungen/${id}/pdf`);
			const buf = Buffer.from(r.b64, 'base64');
			console.log(
				`B Rechnung ${id}: ${r.status} ${r.typ} ${buf.length} B in ${Math.round(performance.now() - t1)} ms`
			);
			if (r.typ?.includes('pdf')) writeFileSync(join(HIER, 'pdf', `b-${id}.pdf`), buf);
		}
	} finally {
		await appProzess.close();
	}
}
