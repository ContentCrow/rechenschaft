// Lädt die Prüfwerkzeuge aus pruefer.json nach .local/pruefer/ (einmalig) und prüft ihre SHA-256.
// Jedes Werkzeug liegt in einem eigenen Ordner; ausgepackt wird nur die XRechnung-Konfiguration.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const WURZEL = resolve(import.meta.dirname, '../..');
export const ORDNER = join(WURZEL, '.local/pruefer');
export const LISTE = JSON.parse(readFileSync(join(import.meta.dirname, 'pruefer.json'), 'utf8'));

const sha256 = (datei) => createHash('sha256').update(readFileSync(datei)).digest('hex');

async function lade(eintrag, ziel) {
	if (existsSync(ziel) && sha256(ziel) === eintrag.sha256) return ziel;
	console.log(`Lade ${eintrag.name} ${eintrag.version} …`);
	const antwort = await fetch(eintrag.url);
	if (!antwort.ok) throw new Error(`${eintrag.url}: HTTP ${antwort.status}`);
	const inhalt = Buffer.from(await antwort.arrayBuffer());
	const summe = createHash('sha256').update(inhalt).digest('hex');
	if (summe !== eintrag.sha256)
		throw new Error(`${eintrag.name}: Prüfsumme ${summe} statt ${eintrag.sha256}`);
	writeFileSync(ziel, inhalt);
	return ziel;
}

/** Pfade zu KoSIT-Validator, XRechnung-Konfiguration (Ordner) und Mustang-CLI */
export async function holePruefer() {
	const { kosit, xrechnung, mustang } = LISTE;
	const ordner = (n) => {
		const o = join(ORDNER, n);
		mkdirSync(o, { recursive: true });
		return o;
	};
	const kositJar = await lade(kosit, join(ordner(`kosit-${kosit.version}`), 'validator.jar'));
	const mustangJar = await lade(mustang, join(ordner(`mustang-${mustang.version}`), 'mustang.jar'));

	// Konfiguration: Zip geprüft laden, beim ersten Mal (oder nach Wechsel) auspacken
	const kOrdner = ordner(`xrechnung-${xrechnung.sha256.slice(0, 12)}`);
	const zip = await lade(xrechnung, join(kOrdner, 'konfiguration.zip'));
	const inhalt = join(kOrdner, 'inhalt');
	if (!existsSync(join(inhalt, 'scenarios.xml'))) {
		rmSync(inhalt, { recursive: true, force: true });
		mkdirSync(inhalt);
		try {
			execFileSync('tar', ['-xf', zip, '-C', inhalt], { stdio: 'pipe' }); // Windows, macOS
		} catch {
			execFileSync('unzip', ['-q', '-o', zip, '-d', inhalt], { stdio: 'pipe' }); // Linux
		}
		if (!existsSync(join(inhalt, 'scenarios.xml')))
			throw new Error('scenarios.xml fehlt in der XRechnung-Konfiguration.');
	}
	return { kositJar, konfiguration: inhalt, mustangJar, verapdfImage: LISTE.verapdf.image };
}
