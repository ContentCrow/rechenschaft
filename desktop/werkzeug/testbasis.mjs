// Legt eine Test-Datenbank an: Einrichtung → Beispieldaten (Rechnungen, Belege, E-Rechnung).
// Nutzt den normalen Node-Server aus build/ (adapter-node).
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import http from 'node:http';
import { join, resolve } from 'node:path';

const WURZEL = resolve(import.meta.dirname, '../..');
const AUSGABE = join(import.meta.dirname, 'ausgabe');
const ZIEL = join(AUSGABE, 'basis');
const PORT = 3911;
const BASIS = `http://127.0.0.1:${PORT}`;

rmSync(ZIEL, { recursive: true, force: true });
mkdirSync(ZIEL, { recursive: true });

const server = spawn(process.execPath, ['build/index.js'], {
	cwd: WURZEL,
	env: {
		...process.env,
		DATABASE_URL: join(ZIEL, 'rechenschaft.db'),
		PORT: String(PORT),
		HOST: '127.0.0.1',
		ORIGIN: BASIS
	},
	stdio: ['ignore', 'pipe', 'pipe']
});
server.stderr.on('data', (d) => process.stderr.write(d));

for (let i = 0; i < 60; i++) {
	try {
		if ((await fetch(`${BASIS}/einrichtung`, { redirect: 'manual' })).status < 500) break;
	} catch {
		// Server startet noch
	}
	await new Promise((r) => setTimeout(r, 250));
}

let cookie = '';
function post(pfad, felder) {
	const body = new URLSearchParams(felder).toString();
	return new Promise((ok, fehler) => {
		const req = http.request(
			BASIS + pfad,
			{
				method: 'POST',
				headers: {
					'content-type': 'application/x-www-form-urlencoded',
					'content-length': Buffer.byteLength(body),
					origin: BASIS.replace('http:', 'https:'),
					cookie
				}
			},
			(res) => {
				let text = '';
				res.on('data', (d) => (text += d));
				res.on('end', () => {
					const neu = (res.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]);
					if (neu.length) cookie = [...cookie.split('; ').filter(Boolean), ...neu].join('; ');
					ok({ status: res.statusCode, location: res.headers.location, text });
				});
			}
		);
		req.on('error', fehler);
		req.end(body);
	});
}

try {
	const e = await post('/einrichtung', {
		firmenname: 'Beispiel GmbH',
		inhaberVorname: 'Erika',
		inhaberNachname: 'Muster',
		email: 'erika@example.org',
		naechsteRechnungsnummer: '1',
		naechsteKundennummer: '10001',
		kleinunternehmerSeit: '2024-01-01'
	});
	console.log('Einrichtung:', e.status, e.location ?? e.text.slice(0, 200));
	const d = await post('/willkommen?/beispieldaten', {});
	console.log('Beispieldaten:', d.status, d.location ?? d.text.slice(0, 200));
} finally {
	server.kill();
}
