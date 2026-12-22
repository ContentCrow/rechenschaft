import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fehlerArt, restic, ResticFehler, type ResticZiel } from './resticAufruf';
import { mitRestic, programm } from './sicherung.testhilfe';
import { leseZielEingabe, sftpVorbereitung } from './sicherungsZiele';
import { erzeugeSshSchluessel } from './sshSchluessel';

/** SFTP-Ziele mit dem echten ssh und restic, ohne Server: Aufruf, Einstellungen, Schlüssel, Meldungen */
const mitSsh = !spawnSync('ssh', ['-V']).error;
const basis = () => {
	// Leerzeichen, Apostroph, Prozentzeichen und Umlaut kommen in Benutzerordnern vor
	const b = join(mkdtempSync(join(tmpdir(), 'rs-sftp-')), "Erika's Büro 100%d");
	mkdirSync(b);
	return b;
};
const ziel = (port = '22'): ResticZiel => ({
	art: 'sftp',
	adresse: 'sftp:nutzer@127.0.0.1:/rechenschaft',
	zugang: { ...erzeugeSshSchluessel(), port }
});
const confVon = (b: string) =>
	join(
		b,
		'sicherung-ssh',
		readdirSync(join(b, 'sicherung-ssh')).find((d) => d.endsWith('.conf'))!
	);

describe('SFTP-Eingabe', () => {
	it('nimmt gültige Angaben an, keine Optionen als Benutzer oder Server', () => {
		const f = (x: Record<string, string>) => {
			const d = new FormData();
			const s = erzeugeSshSchluessel();
			for (const [k, v] of Object.entries({
				art: 'sftp',
				nutzer: 'erika',
				host: 'example.org',
				port: '2222',
				pfad: 'sicherung',
				...s,
				...x
			}))
				d.set(k, v);
			return leseZielEingabe(d);
		};
		expect(f({}).ziel).toMatchObject({
			adresse: 'sftp:erika@example.org:/sicherung',
			zugang: { port: '2222' }
		});
		for (const x of [
			{ nutzer: '-oProxyCommand=x' },
			{ host: '-oProxyCommand=x' },
			{ host: 'a b' },
			{ port: '22 x' },
			{ port: '99999' },
			{ pfad: '/a"b' }
		] as Record<string, string>[])
			expect(f(x).fehler, JSON.stringify(x)).toBeTruthy();
	});
});

it('fehlerArt: offline ist „nicht erreichbar“, nicht „kein Archiv“', () => {
	// So meldet sich restic 0.18 nach allen Wiederholungen, wenn der S3-Server nicht antwortet
	const offline =
		'Fatal: unable to open config file: Stat: Get "https://example.org/bucket/?location=": dial tcp 192.0.2.1:443: connectex: No connection could be made because the target machine actively refused it.\nIs there a repository at the following location?';
	expect(fehlerArt(1, offline)).toBe('nicht-erreichbar');
	expect(
		fehlerArt(
			1,
			'Fatal: unable to open config file: stat X:\\a\\config: no such file\nIs there a repository …'
		)
	).toBe('kein-archiv');
	expect(fehlerArt(10, 'Fatal: repository does not exist')).toBe('kein-archiv');
	// SFTP: Die Zeile von ssh selbst fehlt manchmal, es bleibt nur die Schlussmeldung von restic
	expect(
		fehlerArt(
			1,
			'Fatal: unable to open repository at sftp:erika@example.org:/x: unable to start the sftp session, error: error receiving version packet from server: server unexpectedly closed connection: unexpected EOF'
		)
	).toBe('nicht-erreichbar');
});

describe.skipIf(!mitSsh)('SSH-Schlüssel', () => {
	it('ssh-keygen liest den privaten Teil und kommt auf denselben öffentlichen', () => {
		const { privat, oeffentlich } = erzeugeSshSchluessel();
		const b = basis();
		const v = sftpVorbereitung(b, { ...ziel(), zugang: { privat, oeffentlich, port: '22' } });
		const datei = confVon(b).replace(/\.conf$/, '');
		const r = spawnSync('ssh-keygen', ['-y', '-f', datei], { encoding: 'utf8' });
		expect(r.stderr).toBe('');
		expect(r.stdout.trim().split(' ').slice(0, 2)).toEqual(oeffentlich.split(' ').slice(0, 2));
		v.aufraeumen();
	});
});

describe.skipIf(!mitSsh || !mitRestic)('SFTP-Aufruf', { timeout: 60_000 }, () => {
	it('restic startet ssh mit den richtigen Einstellungen und räumt danach auf', async () => {
		process.env.RECHENSCHAFT_RESTIC = programm;
		// Horcht nur, ob ssh ankommt; antwortet nicht als SSH-Server
		let begruessung = '';
		const server = createServer((s) => {
			s.on('error', () => undefined);
			s.on('data', (d) => {
				begruessung += d.toString('latin1');
				s.destroy();
			});
		});
		await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
		const { port } = server.address() as AddressInfo;
		const b = basis();
		const z = ziel(String(port));
		const v = sftpVorbereitung(b, z);
		try {
			const fehler = await restic(z, 'test', ['cat', 'config'], {
				vorweg: ['--no-cache', ...v.vorweg],
				zeitlimitMs: 40_000
			}).then(
				() => null,
				(e: ResticFehler) => e
			);
			expect(begruessung, fehler?.ausgabe).toMatch(/^SSH-2\.0-OpenSSH/);
			expect(fehler!.art).toBe('nicht-erreichbar');
		} finally {
			v.aufraeumen();
			server.close();
			delete process.env.RECHENSCHAFT_RESTIC;
		}
		expect(readdirSync(join(b, 'sicherung-ssh')).filter((d) => d !== 'known_hosts')).toEqual([]);
	});
});
