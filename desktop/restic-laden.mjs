/**
 * Lädt das restic-Programm für eine Plattform nach desktop/restic/<plattform>-<arch>/ (ADR 0003).
 * Version und SHA-256 stehen fest in restic.json (Prüfsummen vorher mit der GPG-Signatur der
 * restic-Maintainer geprüft). Stimmt die Prüfsumme nicht, bricht der Paketbau ab.
 *
 *   node restic-laden.mjs                 für dieses System
 *   node restic-laden.mjs linux arm64     für ein anderes Ziel
 *
 * Entpacken: Windows-ZIP mit tar (bsdtar ist ab Windows 10 dabei), .bz2 mit bunzip2 (macOS/Linux).
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
	chmodSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const HIER = import.meta.dirname;
const angaben = JSON.parse(readFileSync(join(HIER, 'restic.json'), 'utf8'));

/** Pfad des Programms im Entwicklungsordner (Paket: resources/restic/, siehe main.mjs) */
export const resticPfad = (plattform = process.platform, arch = process.arch) =>
	join(HIER, 'restic', `${plattform}-${arch}`, plattform === 'win32' ? 'restic.exe' : 'restic');

export async function ladeRestic(plattform = process.platform, arch = process.arch) {
	const eintrag = angaben.dateien[`${plattform}-${arch}`];
	if (!eintrag) throw new Error(`restic: keine Datei für ${plattform}-${arch} in restic.json`);
	const ziel = resticPfad(plattform, arch);
	const marke = join(ziel, '..', 'version.txt');
	if (
		existsSync(ziel) &&
		existsSync(marke) &&
		readFileSync(marke, 'utf8').trim() === eintrag.sha256
	)
		return ziel;

	const antwort = await fetch(angaben.quelle + eintrag.datei);
	if (!antwort.ok) throw new Error(`restic: Download fehlgeschlagen (${antwort.status})`);
	const inhalt = Buffer.from(await antwort.arrayBuffer());
	const sha = createHash('sha256').update(inhalt).digest('hex');
	if (sha !== eintrag.sha256)
		throw new Error(`restic: Prüfsumme stimmt nicht für ${eintrag.datei} (${sha})`);

	const arbeit = mkdtempSync(join(tmpdir(), 'restic-'));
	try {
		const archiv = join(arbeit, eintrag.datei);
		writeFileSync(archiv, inhalt);
		mkdirSync(join(ziel, '..'), { recursive: true });
		if (eintrag.datei.endsWith('.zip')) {
			// Unter Windows ausdrücklich das mitgelieferte bsdtar (kann ZIP); ein GNU-tar aus Git-Bash o. Ä.
			// würde „C:“ als entfernten Rechner deuten
			const tar =
				process.platform === 'win32'
					? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
					: 'bsdtar';
			const r = spawnSync(tar, ['-xf', archiv, '-C', arbeit], { stdio: 'inherit' });
			if (r.status !== 0) throw new Error('restic: Entpacken (tar) fehlgeschlagen');
			const exe = readdirSync(arbeit).find((d) => /^restic.*\.exe$/i.test(d));
			if (!exe) throw new Error('restic: Programm nicht im ZIP gefunden');
			rmSync(ziel, { force: true });
			copyFileSync(join(arbeit, exe), ziel); // Temp kann auf einem anderen Laufwerk liegen
		} else {
			const r = spawnSync('bunzip2', ['-c', archiv], { maxBuffer: 256 * 1024 * 1024 });
			if (r.status !== 0) throw new Error('restic: Entpacken (bunzip2) fehlgeschlagen');
			writeFileSync(ziel, r.stdout);
			chmodSync(ziel, 0o755);
		}
	} finally {
		rmSync(arbeit, { recursive: true, force: true });
	}
	// Läuft das Programm auf diesem System, die Version prüfen
	if (plattform === process.platform && arch === process.arch) {
		const v = spawnSync(ziel, ['version'], { encoding: 'utf8' });
		if (!v.stdout?.includes(`restic ${angaben.version}`))
			throw new Error(`restic: unerwartete Version (${v.stdout || v.error})`);
	}
	writeFileSync(marke, eintrag.sha256);
	console.log(`restic ${angaben.version} für ${plattform}-${arch} bereit.`);
	return ziel;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
	await ladeRestic(process.argv[2], process.argv[3]);
}
