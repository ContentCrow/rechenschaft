import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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
		if (!/^[a-z0-9._-]+$/i.test(nutzer)) return { fehler: 'Bitte den Benutzernamen angeben.' };
		if (!/^[a-z0-9.-]+$/i.test(host)) return { fehler: 'Bitte den Servernamen angeben.' };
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

/** ssh-keygen des Systems (Windows: OpenSSH aus System32, sonst aus dem PATH) */
function sshProgramm(name: 'ssh' | 'ssh-keygen') {
	if (process.platform === 'win32') {
		const p = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'OpenSSH', `${name}.exe`);
		if (existsSync(p)) return p;
	}
	return name;
}

/** Neues Schlüsselpaar (ed25519) für ein SFTP-Ziel; der öffentliche Teil kommt zum Anbieter */
export function erzeugeSshSchluessel(): { privat: string; oeffentlich: string } {
	const ordner = mkdtempSync(join(tmpdir(), 'rs-ssh-'));
	try {
		const datei = join(ordner, 'schluessel');
		const r = spawnSync(
			sshProgramm('ssh-keygen'),
			['-q', '-t', 'ed25519', '-N', '', '-C', 'rechenschaft-sicherung', '-f', datei],
			{
				windowsHide: true,
				encoding: 'utf8'
			}
		);
		if (r.status !== 0 || !existsSync(datei))
			throw new Error('Es konnte kein Schlüssel erzeugt werden (OpenSSH fehlt?).');
		return {
			privat: readFileSync(datei, 'utf8'),
			oeffentlich: readFileSync(`${datei}.pub`, 'utf8').trim()
		};
	} finally {
		rmSync(ordner, { recursive: true, force: true });
	}
}

const zitiere = (s: string) => `"${s.replace(/"/g, '')}"`;

/**
 * Für SFTP: Schlüsseldatei nur für die Dauer des Aufrufs (in <basis>/sicherung-ssh, nur für den
 * Benutzer lesbar) und die passende ssh-Kommandozeile für restic. Bekannte Server in einer
 * eigenen known_hosts; beim ersten Kontakt wird der Serverschlüssel übernommen und danach geprüft.
 */
export function sftpVorbereitung(basis: string, ziel: ResticZiel) {
	if (ziel.art !== 'sftp' || !ziel.zugang?.privat)
		return { vorweg: [] as string[], aufraeumen: () => undefined };
	const ordner = join(basis, 'sicherung-ssh');
	mkdirSync(ordner, { recursive: true, mode: 0o700 });
	const datei = join(ordner, `schluessel-${randomBytes(6).toString('hex')}`);
	writeFileSync(datei, ziel.zugang.privat.replace(/\r\n/g, '\n').trimEnd() + '\n', { mode: 0o600 });
	const ziel2 = /^sftp:([^@]+)@([^:]+):/.exec(ziel.adresse);
	const befehl = [
		zitiere(sshProgramm('ssh')),
		'-i',
		zitiere(datei),
		'-p',
		ziel.zugang.port ?? '22',
		'-o',
		'BatchMode=yes',
		'-o',
		'StrictHostKeyChecking=accept-new',
		'-o',
		`UserKnownHostsFile=${zitiere(join(ordner, 'known_hosts'))}`,
		'-o',
		'IdentitiesOnly=yes',
		`${ziel2?.[1]}@${ziel2?.[2]}`,
		'-s',
		'sftp'
	].join(' ');
	return {
		vorweg: ['-o', `sftp.command=${befehl}`],
		aufraeumen: () => rmSync(datei, { force: true })
	};
}
