import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { Readable } from 'node:stream';

/**
 * Aufruf des mitgelieferten restic-Programms (ADR 0003). Die Desktop-Hülle setzt den Pfad in
 * RECHENSCHAFT_RESTIC. restic bekommt eine eigene, schlanke Umgebung: nur was es zum Laufen braucht,
 * dazu Archiv, Passwort und ggf. S3-Zugang – keine geerbten Variablen der App.
 */
export const resticProgramm = () => {
	const p = process.env.RECHENSCHAFT_RESTIC;
	return p && existsSync(p) ? p : null;
};

export type ResticZiel = {
	art: 'ordner' | 's3' | 'sftp';
	adresse: string;
	zugang?: Record<string, string> | null;
};

export type FehlerArt =
	| 'kein-archiv'
	| 'passwort'
	| 'gesperrt'
	| 'voll'
	| 'nicht-erreichbar'
	| 'unvollstaendig'
	| 'abgebrochen'
	| 'sonstig';

export class ResticFehler extends Error {
	constructor(
		message: string,
		readonly art: FehlerArt,
		readonly code: number | null,
		readonly ausgabe: string
	) {
		super(message);
	}
}

/** Verständliche Meldung aus Exitcode und Fehlerausgabe (restic ≥ 0.17: 10, 11, 12) */
export function fehlerArt(code: number | null, stderr: string): FehlerArt {
	if (code === 10 || /repository does not exist/i.test(stderr)) return 'kein-archiv';
	if (code === 12 || /wrong password|no key found/i.test(stderr)) return 'passwort';
	if (code === 11 || /unable to create lock|repository is already locked/i.test(stderr))
		return 'gesperrt';
	if (code === 3) return 'unvollstaendig';
	// Ordnerziel (Linux/macOS: ENOSPC, Windows: ERROR_DISK_FULL), S3/SFTP-Kontingent
	if (
		/no space left on device|not enough space on the disk|disk full|quota ?exceeded/i.test(stderr)
	)
		return 'voll';
	if (
		/no such host|connection refused|timeout|i\/o timeout|dial tcp|network is unreachable|permission denied|access denied|ssh|sftp session/i.test(
			stderr
		)
	)
		return 'nicht-erreichbar';
	// Erst nach den Netzwerkfehlern: restic hängt „Is there a repository …?“ an jeden Fehler beim Öffnen
	if (/unable to open config file|Is there a repository/i.test(stderr)) return 'kein-archiv';
	return 'sonstig';
}

const MELDUNGEN: Record<FehlerArt, string> = {
	'kein-archiv': 'Am Ziel gibt es noch kein Sicherungsarchiv.',
	passwort: 'Das Sicherungspasswort passt nicht zu diesem Archiv.',
	gesperrt: 'Das Archiv ist gerade durch einen anderen Vorgang gesperrt.',
	voll: 'Am Ziel ist kein Platz mehr frei.',
	abgebrochen: 'Das Sicherungsprogramm hat das Zeitlimit überschritten und wurde beendet.',
	'nicht-erreichbar': 'Das Ziel ist nicht erreichbar oder der Zugang wurde abgelehnt.',
	unvollstaendig: 'Einige Dateien konnten nicht gelesen werden.',
	sonstig: 'restic hat einen Fehler gemeldet.'
};

/** Umgebung für restic: Systemvariablen zum Laufen plus Archiv, Passwort und Zugang */
function umgebung(ziel: ResticZiel, passwort: string, cacheOrdner?: string) {
	const env: Record<string, string> = {};
	for (const k of [
		'PATH',
		'Path',
		'SystemRoot',
		'SYSTEMROOT',
		'TEMP',
		'TMP',
		'HOME',
		'USERPROFILE',
		'LOCALAPPDATA',
		'APPDATA',
		'ProgramData', // ohne sie beendet sich ssh unter Windows sofort und ohne Meldung
		'XDG_CACHE_HOME'
	])
		if (process.env[k]) env[k] = process.env[k]!;
	env.RESTIC_REPOSITORY = ziel.adresse;
	env.RESTIC_PASSWORD = passwort;
	env.RESTIC_PROGRESS_FPS = '1';
	if (cacheOrdner) env.RESTIC_CACHE_DIR = cacheOrdner;
	if (ziel.art === 's3' && ziel.zugang) {
		env.AWS_ACCESS_KEY_ID = ziel.zugang.schluesselId ?? '';
		env.AWS_SECRET_ACCESS_KEY = ziel.zugang.geheim ?? '';
		if (ziel.zugang.region) env.AWS_DEFAULT_REGION = ziel.zugang.region;
	}
	return env;
}

export type AufrufOptionen = {
	/** Daten für --stdin (Export): Buffer oder ein Strom von Teilen (mit Gegendruck geschrieben) */
	eingabe?: Buffer | Iterable<Buffer> | AsyncIterable<Buffer>;
	cwd?: string;
	zeitlimitMs?: number;
	cacheOrdner?: string;
	/** zusätzliche Argumente vor dem Befehl, z. B. -o sftp.command=… */
	vorweg?: string[];
	/** Bricht restic ab (z. B. eine Probe, wenn die App beendet wird) */
	signal?: AbortSignal;
	/** Ausgabe als Strom verarbeiten, statt sie als Text zu sammeln (restic dump) */
	verarbeite?: (strom: AsyncIterable<Buffer>) => Promise<void>;
};

/** restic ausführen; wirft ResticFehler mit verständlicher Meldung */
export function restic(
	ziel: ResticZiel,
	passwort: string,
	args: string[],
	{
		eingabe,
		cwd,
		zeitlimitMs = 6 * 60 * 60 * 1000,
		cacheOrdner,
		vorweg = [],
		signal,
		verarbeite
	}: AufrufOptionen = {}
): Promise<{ stdout: string; stderr: string }> {
	const programm = resticProgramm();
	if (!programm)
		return Promise.reject(new ResticFehler('Das Sicherungsprogramm fehlt.', 'sonstig', null, ''));
	const abbruchFehler = () =>
		new ResticFehler('Der Vorgang wurde abgebrochen.', 'abgebrochen', null, '');
	if (signal?.aborted) return Promise.reject(abbruchFehler());
	return new Promise((fertig, fehlschlag) => {
		const kind = spawn(programm, [...vorweg, ...args], {
			cwd,
			env: umgebung(ziel, passwort, cacheOrdner),
			windowsHide: true,
			stdio: [eingabe ? 'pipe' : 'ignore', 'pipe', 'pipe']
		});
		let stdout = '';
		let stderr = '';
		let lesefehler: Error | null = null;
		let abgelaufen = false;
		let verarbeitung: Promise<void> | null = null;
		let verarbeitungsfehler: unknown = null;
		if (verarbeite)
			verarbeitung = verarbeite(kind.stdout! as AsyncIterable<Buffer>).catch((e) => {
				verarbeitungsfehler = e ?? new Error('Unbekannter Fehler');
				kind.kill();
			});
		else kind.stdout!.on('data', (d) => (stdout += d));
		const brichAb = () => kind.kill();
		signal?.addEventListener('abort', brichAb, { once: true });
		kind.stderr!.on('data', (d) => {
			stderr += d;
			if (stderr.length > 200_000) stderr = stderr.slice(-100_000);
		});
		const uhr = setTimeout(() => {
			abgelaufen = true;
			kind.kill();
		}, zeitlimitMs);
		kind.on('error', (e) => {
			clearTimeout(uhr);
			signal?.removeEventListener('abort', brichAb);
			fehlschlag(
				new ResticFehler(`Sicherungsprogramm nicht startbar: ${e.message}`, 'sonstig', null, '')
			);
		});
		kind.on('close', async (code) => {
			clearTimeout(uhr);
			signal?.removeEventListener('abort', brichAb);
			await verarbeitung;
			if (signal?.aborted) return fehlschlag(abbruchFehler());
			// Endet restic selbst mit einem Fehler, sagt der mehr als der abgerissene Strom
			if (verarbeitungsfehler && (code === 0 || code === null) && !abgelaufen)
				return fehlschlag(verarbeitungsfehler);
			if (lesefehler)
				return fehlschlag(
					new ResticFehler(
						`Export konnte nicht gelesen werden: ${lesefehler.message}`,
						'sonstig',
						code,
						stderr
					)
				);
			if (code === 0 && !abgelaufen) return fertig({ stdout, stderr });
			const art = abgelaufen ? 'abgebrochen' : fehlerArt(code, stderr);
			const letzte = stderr.trim().split('\n').filter(Boolean).slice(-3).join(' · ');
			fehlschlag(
				new ResticFehler(
					`${MELDUNGEN[art]}${letzte ? ` (${letzte.slice(0, 300)})` : ''}`,
					art,
					code,
					stderr
				)
			);
		});
		if (eingabe) {
			kind.stdin!.on('error', () => undefined); // restic beendet sich vorzeitig: Fehler kommt über close
			const quelle = Readable.from(Buffer.isBuffer(eingabe) ? [eingabe] : eingabe, {
				objectMode: false
			});
			quelle.on('error', (e) => {
				lesefehler = e;
				kind.kill();
			});
			quelle.pipe(kind.stdin!);
		}
	});
}
