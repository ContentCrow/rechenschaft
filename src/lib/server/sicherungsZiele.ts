import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { isAbsolute, join } from 'node:path';
import type { ResticZiel } from './resticAufruf';

/**
 * Sicherungsziele (ADR 0003): Eingaben prüfen und in die restic-Schreibweise bringen; SFTP mit
 * eigenem SSH-Schlüssel (restic kann kein Passwort-Login).
 */
export type ZielEingabe = {
	art: 'ordner' | 's3' | 'sftp';
	name: string;
	adresse: string;
	zugang: Record<string, string> | null;
};

const text = (f: FormData, n: string) => String(f.get(n) ?? '').trim();

export function leseZielEingabe(f: FormData): { ziel?: ZielEingabe; fehler?: string } {
	const art = text(f, 'art');
	const name = text(f, 'name').slice(0, 80);
	if (art === 'ordner') {
		const ordner = text(f, 'ordner');
		if (!ordner || !isAbsolute(ordner))
			return { fehler: 'Bitte einen vollständigen Ordnerpfad wählen.' };
		return { ziel: { art, name: name || 'Ordner', adresse: ordner, zugang: null } };
	}
	if (art === 's3') {
		const endpunkt = text(f, 'endpunkt').replace(/\/+$/, '');
		const bucket = text(f, 'bucket');
		const unterordner = text(f, 'unterordner').replace(/^\/+|\/+$/g, '');
		const schluesselId = text(f, 'schluesselId');
		const geheim = text(f, 'geheim');
		if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(endpunkt))
			return { fehler: 'Bitte die Endpunkt-Adresse des Anbieters angeben (beginnt mit https://).' };
		if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket))
			return {
				fehler: 'Der Bucket-Name ist ungültig (Kleinbuchstaben, Ziffern, Punkt, Bindestrich).'
			};
		if (!schluesselId || !geheim) return { fehler: 'Bitte Schlüssel-ID und Geheimnis eintragen.' };
		const region = text(f, 'region');
		return {
			ziel: {
				art,
				name: name || bucket,
				adresse: `s3:${endpunkt}/${bucket}${unterordner ? `/${unterordner}` : ''}`,
				zugang: { schluesselId, geheim, ...(region ? { region } : {}) }
			}
		};
	}
	if (art === 'sftp') {
		const nutzer = text(f, 'nutzer');
		const host = text(f, 'host');
		const port = text(f, 'port') || '22';
		const pfad = text(f, 'pfad') || '/rechenschaft';
		if (!/^[a-z0-9_][a-z0-9._-]*$/i.test(nutzer))
			return { fehler: 'Bitte den Benutzernamen angeben.' };
		if (!/^[a-z0-9][a-z0-9.-]*$/i.test(host)) return { fehler: 'Bitte den Servernamen angeben.' };
		if (!/^\d{1,5}$/.test(port) || Number(port) > 65535)
			return { fehler: 'Der Port ist ungültig.' };
		if (/[\s"'`$;|&]/.test(pfad))
			return { fehler: 'Der Pfad darf keine Leer- oder Sonderzeichen enthalten.' };
		const privat = text(f, 'privat');
		const oeffentlich = text(f, 'oeffentlich');
		if (!privat.includes('PRIVATE KEY') || !oeffentlich.startsWith('ssh-ed25519 '))
			return { fehler: 'Bitte zuerst einen Schlüssel erzeugen und beim Anbieter hinterlegen.' };
		return {
			ziel: {
				art,
				name: name || host,
				adresse: `sftp:${nutzer}@${host}:${pfad.startsWith('/') ? pfad : `/${pfad}`}`,
				zugang: { privat, oeffentlich, port }
			}
		};
	}
	return { fehler: 'Unbekannte Art des Ziels.' };
}

/** ssh des Systems (Windows: OpenSSH aus System32, sonst aus dem PATH) */
function sshProgramm() {
	if (process.platform === 'win32') {
		const p = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe');
		if (existsSync(p)) return p;
	}
	return 'ssh';
}

/**
 * Ordner nur für den angemeldeten Benutzer. Unter Windows wirkt `mode` nicht: Die Dateien erben die
 * Rechte des Datenordners, und ssh lehnt Schlüssel und Einstellungen ab, die andere lesen dürfen.
 */
function schuetzeOrdner(ordner: string) {
	mkdirSync(ordner, { recursive: true, mode: 0o700 });
	if (process.platform !== 'win32') return;
	const { USERDOMAIN, USERNAME, SystemRoot } = process.env;
	const benutzer = `${USERDOMAIN ? `${USERDOMAIN}\\` : ''}${USERNAME || userInfo().username}`;
	spawnSync(
		join(SystemRoot ?? 'C:\\Windows', 'System32', 'icacls.exe'),
		[ordner, '/inheritance:r', '/grant:r', `${benutzer}:(OI)(CI)F`],
		{ windowsHide: true, stdio: 'ignore' }
	);
}

const zitiere = (s: string) => `"${s.replace(/"/g, '')}"`;
/** Dateipfad in einer ssh_config: „/“ geht auch unter Windows, „%“ leitet sonst Platzhalter ein */
const sshPfad = (s: string) =>
	zitiere((process.platform === 'win32' ? s.replace(/\\/g, '/') : s).replace(/%/g, '%%'));
/** restic liest den Wert von `-o` als CSV-Zeile: als ein Feld mit verdoppelten Anführungszeichen */
const resticOption = (s: string) => `"${s.replace(/"/g, '""')}"`;

/**
 * Für SFTP: Schlüsseldatei und ssh-Einstellungen nur für die Dauer des Aufrufs (in
 * <basis>/sicherung-ssh, nur für den Benutzer lesbar) und die passende ssh-Kommandozeile für restic.
 * Bekannte Server in einer eigenen known_hosts; beim ersten Kontakt wird der Serverschlüssel
 * übernommen und danach geprüft.
 *
 * Die Einstellungen stehen in einer Datei statt in `-o …`: restic zerlegt die Kommandozeile selbst und
 * trennt dabei auch an Anführungszeichen mitten im Wort (`UserKnownHostsFile="…"` ergäbe zwei Teile).
 */
export function sftpVorbereitung(basis: string, ziel: ResticZiel) {
	if (ziel.art !== 'sftp' || !ziel.zugang?.privat)
		return { vorweg: [] as string[], aufraeumen: () => undefined };
	const server = /^sftp:([^@]+@[^:]+):/.exec(ziel.adresse)?.[1];
	if (!server) throw new Error('Die Adresse des SFTP-Ziels ist ungültig.');
	const ordner = join(basis, 'sicherung-ssh');
	schuetzeOrdner(ordner);
	const schluessel = join(ordner, `schluessel-${randomBytes(6).toString('hex')}`);
	const einstellungen = `${schluessel}.conf`;
	writeFileSync(schluessel, ziel.zugang.privat.replace(/\r\n/g, '\n').trimEnd() + '\n', {
		mode: 0o600
	});
	writeFileSync(
		einstellungen,
		[
			`Port ${ziel.zugang.port ?? '22'}`,
			`IdentityFile ${sshPfad(schluessel)}`,
			'IdentitiesOnly yes',
			'BatchMode yes',
			'StrictHostKeyChecking accept-new',
			`UserKnownHostsFile ${sshPfad(join(ordner, 'known_hosts'))}`,
			''
		].join('\n'),
		{ mode: 0o600 }
	);
	const befehl = `${zitiere(sshProgramm())} -F ${zitiere(einstellungen)} ${server} -s sftp`;
	return {
		vorweg: ['-o', resticOption(`sftp.command=${befehl}`)],
		aufraeumen: () => {
			for (const d of [schluessel, einstellungen]) rmSync(d, { force: true });
		}
	};
}
