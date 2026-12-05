// Welches Programm die Ende-zu-Ende-Prüfungen starten.
// Gepackt: Kopie von paket/win-unpacked in einen Temp-Ordner AUSSERHALB des Repos – sonst fände Node
// beim Hochwandern die node_modules des Entwicklungsordners, und ein unvollständiges Paket fiele
// nicht auf (so geschehen: better-sqlite3 fehlte im installierten Programm, die Tests liefen grün).
import { cpSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const WURZEL = resolve(import.meta.dirname, '../..');
const ENTPACKT = join(WURZEL, 'desktop/paket/win-unpacked');

/** @param {boolean} gepackt */
export function programm(gepackt) {
	if (!gepackt)
		return {
			executablePath: join(WURZEL, 'desktop/node_modules/electron/dist/electron.exe'),
			args: [join(WURZEL, 'desktop')]
		};
	if (!existsSync(ENTPACKT)) throw new Error('Kein Paket: zuerst in desktop/ „npm run paket“.');
	const ziel = join(tmpdir(), 'rechenschaft-gepackt-test');
	rmSync(ziel, { recursive: true, force: true });
	cpSync(ENTPACKT, ziel, { recursive: true });
	return { executablePath: join(ziel, 'Rechenschaft.exe') };
}
