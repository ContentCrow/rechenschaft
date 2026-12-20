/**
 * Kopiert die gebaute App (../build, ../drizzle) nach desktop/app/ – von dort lädt sie Electron
 * beim Entwickeln, und electron-builder packt sie als resources/app ins Installationspaket.
 * Vorher im Hauptordner: npm run build
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ladeRestic } from './restic-laden.mjs';

const wurzel = resolve(import.meta.dirname, '..');
const ziel = resolve(import.meta.dirname, 'app');

if (!existsSync(resolve(wurzel, 'build', 'adapter-node.js'))) {
	console.error('build/ fehlt. Erst im Hauptordner „npm run build“ ausführen.');
	process.exit(1);
}
rmSync(ziel, { recursive: true, force: true });
cpSync(resolve(wurzel, 'build'), resolve(ziel, 'build'), { recursive: true });
cpSync(resolve(wurzel, 'drizzle'), resolve(ziel, 'drizzle'), { recursive: true });
// Kurzer Commit für „Einstellungen → Updates“ und Fehlermeldungen: Zwei Pakete derselben Version
// lassen sich so unterscheiden. „+“ heißt: mit Änderungen, die in keinem Commit stehen.
const git = (...args) => execFileSync('git', args, { cwd: wurzel, encoding: 'utf8' }).trim();
let bau = 'unbekannt';
try {
	bau = git('rev-parse', '--short=7', 'HEAD') + (git('status', '--porcelain', '-uno') ? '+' : '');
} catch {
	// ohne Git (Quellarchiv)
}
writeFileSync(resolve(ziel, 'bau.json'), JSON.stringify({ commit: bau }));
console.log(`App nach desktop/app kopiert (Build ${bau}).`);
// Lizenzhinweise der Fremdpakete (resources/THIRD-PARTY-NOTICES.txt im Paket)
await import('./lizenzhinweise.mjs');
// Sicherungsprogramm für dieses System (Paketbau für andere Ziele: node restic-laden.mjs <os> <arch>)
await ladeRestic();
