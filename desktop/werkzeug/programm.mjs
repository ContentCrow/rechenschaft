// Welches Programm die Ende-zu-Ende-Prüfungen starten.
// Gepackt: Kopie von paket/win-unpacked (macOS: paket/mac*/Rechenschaft.app) in einen Temp-Ordner AUSSERHALB des Repos – sonst fände Node
// beim Hochwandern die node_modules des Entwicklungsordners, und ein unvollständiges Paket fiele
// nicht auf (so geschehen: better-sqlite3 fehlte im installierten Programm, die Tests liefen grün).
import { cpSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';

const WURZEL = resolve(import.meta.dirname, '../..');
const MAC = process.platform === 'darwin';
const PAKET = join(WURZEL, 'desktop/paket');
const ENTPACKT = MAC
	? join(PAKET, (existsSync(PAKET) && readdirSync(PAKET).find((n) => /^mac(-|$)/.test(n))) || 'mac')
	: join(PAKET, 'win-unpacked');

/** @param {boolean} gepackt */
export function programm(gepackt) {
	if (!gepackt)
		return {
			executablePath: join(
				WURZEL,
				'desktop/node_modules/electron/dist',
				MAC ? 'Electron.app/Contents/MacOS/Electron' : 'electron.exe'
			),
			args: [join(WURZEL, 'desktop')]
		};
	if (!existsSync(ENTPACKT)) throw new Error('Kein Paket: zuerst in desktop/ „npm run paket“.');
	// Je Prüfung ein eigener Ordner, damit mehrere gleichzeitig laufen können
	const ziel = join(
		tmpdir(),
		`rechenschaft-gepackt-${basename(process.argv[1] ?? 'test', '.mjs')}`
	);
	rmSync(ziel, { recursive: true, force: true });
	// Verweise in den Frameworks (macOS) unverändert übernehmen, sonst zeigen sie ins Repo zurück
	cpSync(ENTPACKT, ziel, { recursive: true, verbatimSymlinks: true });
	return {
		executablePath: join(
			ziel,
			MAC ? 'Rechenschaft.app/Contents/MacOS/Rechenschaft' : 'Rechenschaft.exe'
		)
	};
}
