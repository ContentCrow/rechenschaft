import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import Cipher from 'better-sqlite3-multiple-ciphers';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { oeffneDatenbank, type DB } from './db/oeffnen';
import { sicherungEinstellungen, sicherungsZiele } from './db/schema';
import { richteEin } from './einrichtung';
import { legeDemoNutzerAn } from './demodaten';
import { entferneBeleg } from './belege';
import { entferneAusAblage, leseDatei, speichereDatei } from './dateien';
import { setzeDatenschluesselFuerTests } from './dateiKrypto';
import { leseZip } from './zipLesen';
import { fehlerArt, restic, type ResticZiel } from './resticAufruf';
import {
	einstellungen,
	faelligeZiele,
	letzteLaeufe,
	protokolliereLauf,
	sichere,
	sicherungsAmpel,
	sicherungVorBeendenNoetig
} from './sicherung';
import { erstelleSchnappschuss, STAND_ORDNER } from './schnappschuss';
import {
	bereiteWiederherstellungVor,
	faelligeProbe,
	listeGenerationen,
	pruefeStand,
	pruefeZiel
} from './wiederherstellung';
import { bestaetigeNotfallblatt, notfallblattAktuell } from './notfallblatt';

/**
 * Fehlerfälle der Datensicherung (Plan S4, Prüfberichte 23.11.2026): restic-Exitcodes, Abbruch,
 * voller Datenträger, ausstehende Sicherung, Schlüsseltausch und gelöschte Belege.
 */

const programm = resolve(
	'desktop/restic',
	`${process.platform}-${process.arch}`,
	process.platform === 'win32' ? 'restic.exe' : 'restic'
);
const mitRestic = existsSync(programm);
const g = globalThis as { __rechenschaftDbSchluessel?: string };
const resticVorher = process.env.RECHENSCHAFT_RESTIC;

afterEach(() => {
	if (resticVorher === undefined) delete process.env.RECHENSCHAFT_RESTIC;
	else process.env.RECHENSCHAFT_RESTIC = resticVorher;
});

const einrichtung = {
	firmenname: 'Beispiel GmbH',
	inhaberVorname: 'Erika',
	inhaberNachname: 'Muster',
	email: 'erika@example.org',
	passwort: 'x'.repeat(12),
	naechsteRechnungsnummer: 1,
	naechsteKundennummer: 10001,
	kleinunternehmerSeit: '2023-01-01'
};

async function aufbau(schluessel?: string) {
	const basis = mkdtempSync(join(tmpdir(), 'rs-faelle-'));
	const db = schluessel
		? oeffneDatenbank(join(basis, 'rechenschaft.db'), 'drizzle', { schluessel, treiber: Cipher })
		: oeffneDatenbank(':memory:');
	await richteEin(db, einrichtung);
	const { firmaId } = await legeDemoNutzerAn(db, basis, {
		name: 'Demo Nutzer',
		email: 'demo@example.org',
		passwort: 'demo-passwort-123'
	});
	return { db, basis, firmaId };
}

const beleg = (db: DB, basis: string, firmaId: number, text: string) =>
	speichereDatei(db, basis, {
		firmaId,
		besitzerTyp: 'ausgabe',
		besitzerId: 1,
		art: 'beleg',
		inhalt: Buffer.from(`%PDF-1.4 ${text}`),
		name: `${text}.pdf`,
		mime: 'application/pdf'
	});

const ordnerZiel = (db: DB, name: string, adresse: string) =>
	db.insert(sicherungsZiele).values({ art: 'ordner', name, adresse }).returning().get();

// ------------------------------------------------------------------ restic-Exitcodes

/** Ersatz für restic: Node führt `code` aus, die restic-Argumente landen in process.argv */
const ersatz = (code: string) => ({ vorweg: ['-e', code, '--'] });
const ziel: ResticZiel = { art: 'ordner', adresse: join(tmpdir(), 'rs-ersatz-gibt-es-nicht') };

describe('restic-Exitcodes und Fehlerausgabe', { timeout: 30_000 }, () => {
	it('ordnet Exitcodes und typische Meldungen zu', () => {
		expect(fehlerArt(10, '')).toBe('kein-archiv');
		expect(
			fehlerArt(
				1,
				'Fatal: unable to open config file: Stat: … Is there a repository at the following location?'
			)
		).toBe('kein-archiv');
		expect(fehlerArt(12, '')).toBe('passwort');
		expect(fehlerArt(1, 'Fatal: wrong password or no key found')).toBe('passwort');
		expect(fehlerArt(11, '')).toBe('gesperrt');
		expect(
			fehlerArt(1, 'unable to create lock in backend: repository is already locked by PID 4711')
		).toBe('gesperrt');
		expect(fehlerArt(3, '')).toBe('unvollstaendig');
		expect(
			fehlerArt(
				1,
				'Fatal: unable to save snapshot: write /ziel/data/ab/cd: no space left on device'
			)
		).toBe('voll');
		expect(
			fehlerArt(1, 'Save(<data/1234>) returned error: There is not enough space on the disk.')
		).toBe('voll');
		expect(
			fehlerArt(1, 'Get "https://s3.example.org/": dial tcp: lookup s3.example.org: no such host')
		).toBe('nicht-erreichbar');
		expect(fehlerArt(1, 'ssh: connect to host sftp.example.org port 22: Connection refused')).toBe(
			'nicht-erreichbar'
		);
		expect(fehlerArt(1, 'etwas Unerwartetes')).toBe('sonstig');
	});

	it('Exitcode und letzte Zeilen der Fehlerausgabe kommen in der Meldung an', async () => {
		process.env.RECHENSCHAFT_RESTIC = process.execPath;
		await expect(
			restic(
				ziel,
				'x',
				['snapshots'],
				ersatz('console.error("Zeile 1\\nFatal: wrong password or no key found"); process.exit(12)')
			)
		).rejects.toMatchObject({
			art: 'passwort',
			code: 12,
			message: expect.stringMatching(/passt nicht.*wrong password/)
		});
		await expect(
			restic(
				ziel,
				'x',
				['backup'],
				ersatz('console.error("no space left on device"); process.exit(1)')
			)
		).rejects.toMatchObject({ art: 'voll', message: expect.stringMatching(/kein Platz/) });
		await expect(restic(ziel, 'x', ['backup'], ersatz('process.exit(3)'))).rejects.toMatchObject({
			art: 'unvollstaendig',
			code: 3
		});
		// Erfolg: Ausgabe wird zurückgegeben; die Argumente kommen unverändert an
		const r = await restic(
			ziel,
			'x',
			['snapshots', '--json'],
			ersatz('console.log(JSON.stringify(process.argv.slice(1)))')
		);
		expect(JSON.parse(r.stdout)).toEqual(['snapshots', '--json']);
	});

	it('restic bekommt nur Archiv, Passwort und die nötigen Systemvariablen', async () => {
		process.env.RECHENSCHAFT_RESTIC = process.execPath;
		process.env.RECHENSCHAFT_GEHEIM_TEST = 'darf-nicht-durch';
		try {
			const r = await restic(
				ziel,
				'geheim',
				['x'],
				ersatz('console.log(JSON.stringify(process.env))')
			);
			const env = JSON.parse(r.stdout) as Record<string, string>;
			expect(env.RESTIC_PASSWORD).toBe('geheim');
			expect(env.RESTIC_REPOSITORY).toBe(ziel.adresse);
			expect(env.RECHENSCHAFT_GEHEIM_TEST).toBeUndefined();
		} finally {
			delete process.env.RECHENSCHAFT_GEHEIM_TEST;
		}
	});

	it('Zeitlimit: restic wird beendet und der Abbruch verständlich gemeldet', async () => {
		process.env.RECHENSCHAFT_RESTIC = process.execPath;
		await expect(
			restic(ziel, 'x', ['backup'], { ...ersatz('setTimeout(() => {}, 60_000)'), zeitlimitMs: 300 })
		).rejects.toMatchObject({ art: 'abgebrochen', message: expect.stringMatching(/Zeitlimit/) });
	});

	it('restic endet vorzeitig, während der Export noch läuft: Fehler statt Hängen', async () => {
		process.env.RECHENSCHAFT_RESTIC = process.execPath;
		function* gross() {
			for (let i = 0; i < 200; i++) yield randomBytes(256 * 1024); // 50 MB, mehr als jeder Puffer
		}
		await expect(
			restic(ziel, 'x', ['backup', '--stdin'], {
				...ersatz('console.error("no space left on device"); process.exit(1)'),
				eingabe: gross()
			})
		).rejects.toMatchObject({ art: 'voll' });
	});

	it('der Export bricht beim Lesen ab: restic wird beendet, die Meldung nennt den Export', async () => {
		process.env.RECHENSCHAFT_RESTIC = process.execPath;
		function* bricht() {
			yield Buffer.from('PK');
			throw new Error('Lesefehler (Test)');
		}
		await expect(
			restic(ziel, 'x', ['backup', '--stdin'], {
				...ersatz('process.stdin.resume(); setTimeout(() => {}, 60_000)'),
				eingabe: bricht()
			})
		).rejects.toThrow(/Export konnte nicht gelesen werden: Lesefehler \(Test\)/);
	});
});

// ------------------------------------------------------------------ Ausstehende Sicherung, Ampel

describe('ausstehende Sicherung und Ampel', () => {
	const STUNDE = 3_600_000;
	const TAG = 24 * STUNDE;
	const jetzt = Date.parse('2026-11-30T12:00:00Z');

	function mitZielen() {
		const db = oeffneDatenbank(':memory:');
		const a = ordnerZiel(db, 'A', join(tmpdir(), 'rs-a'));
		const b = ordnerZiel(db, 'B', join(tmpdir(), 'rs-b'));
		return { db, a, b };
	}
	const setze = (db: DB, id: number, werte: Partial<typeof sicherungsZiele.$inferInsert>) =>
		db.update(sicherungsZiele).set(werte).where(eq(sicherungsZiele.id, id)).run();
	const lauf = (
		db: DB,
		zielId: number,
		ok: boolean,
		vorMs: number,
		art: 'sicherung' | 'probe' = 'sicherung'
	) =>
		protokolliereLauf(db, {
			art,
			zielId,
			generation: null,
			beginn: new Date(jetzt - vorMs),
			ok,
			meldung: ok ? 'ok' : 'Fehler'
		});

	it('neue Ziele sind sofort fällig, gesicherte erst nach einem Tag, ausgeschaltete nie', () => {
		const { db, a, b } = mitZielen();
		expect(faelligeZiele(db, jetzt).map((z) => z.name)).toEqual(['A', 'B']);
		setze(db, a.id, { letzteSicherungAm: new Date(jetzt - 23 * STUNDE) });
		setze(db, b.id, { letzteSicherungAm: new Date(jetzt - 25 * STUNDE) });
		expect(faelligeZiele(db, jetzt).map((z) => z.name)).toEqual(['B']);
		setze(db, b.id, { aktiv: false });
		expect(faelligeZiele(db, jetzt)).toEqual([]);
	});

	it('nach einem Fehlschlag frühestens nach einer Stunde erneut, das Alter zählt ab dem letzten Erfolg', () => {
		const { db, a, b } = mitZielen();
		setze(db, b.id, { aktiv: false });
		setze(db, a.id, { letzteSicherungAm: new Date(jetzt - 2 * TAG), letzterFehler: 'Fehler' });
		lauf(db, a.id, false, 30 * 60_000);
		expect(faelligeZiele(db, jetzt)).toEqual([]);
		expect(faelligeZiele(db, jetzt + 31 * 60_000).map((z) => z.name)).toEqual(['A']);
		// Gescheiterte Läufe verjüngen die Sicherung nicht
		expect(sicherungsAmpel(db, jetzt)).toMatchObject({ farbe: 'gelb' });
		expect(sicherungsAmpel(db, jetzt + 2 * TAG)).toMatchObject({
			farbe: 'rot',
			text: expect.stringMatching(/vor 4 Tagen/)
		});
	});

	it('vor dem Beenden sichern, wenn ein aktives Ziel länger als eine Stunde nicht gesichert wurde', () => {
		const { db, a, b } = mitZielen();
		expect(sicherungVorBeendenNoetig(db, jetzt)).toBe(true);
		setze(db, a.id, { letzteSicherungAm: new Date(jetzt - 10 * 60_000) });
		setze(db, b.id, { letzteSicherungAm: new Date(jetzt - 2 * STUNDE) });
		expect(sicherungVorBeendenNoetig(db, jetzt)).toBe(true);
		setze(db, b.id, { aktiv: false });
		expect(sicherungVorBeendenNoetig(db, jetzt)).toBe(false);
	});

	it('Ampel: rot ohne Ziel oder ohne Sicherung, gelb bei Fehler, Alter oder fehlender Probe, sonst grün', () => {
		const leer = oeffneDatenbank(':memory:');
		expect(sicherungsAmpel(leer, jetzt).farbe).toBe('rot');
		const { db, a, b } = mitZielen();
		setze(db, a.id, { letzteSicherungAm: new Date(jetzt - STUNDE) });
		expect(sicherungsAmpel(db, jetzt)).toMatchObject({
			farbe: 'rot',
			text: expect.stringMatching(/nicht in alle Ziele/)
		});
		setze(db, b.id, { letzteSicherungAm: new Date(jetzt - 2 * STUNDE) });
		expect(sicherungsAmpel(db, jetzt)).toMatchObject({
			farbe: 'gelb',
			text: expect.stringMatching(/Noch keine Wiederherstellungsprobe/)
		});
		lauf(db, a.id, true, 50 * TAG, 'probe');
		expect(sicherungsAmpel(db, jetzt).text).toMatch(/überfällig/);
		lauf(db, a.id, true, 5 * TAG, 'probe');
		expect(sicherungsAmpel(db, jetzt).farbe).toBe('gruen');
		expect(sicherungsAmpel(db, jetzt + 40 * STUNDE)).toMatchObject({
			farbe: 'gelb',
			text: expect.stringMatching(/Stunden/)
		});
		setze(db, b.id, { letzterFehler: 'Ziel nicht erreichbar' });
		expect(sicherungsAmpel(db, jetzt)).toMatchObject({
			farbe: 'gelb',
			text: expect.stringMatching(/Fehler/)
		});
	});

	it('Probe fällig: das Ziel mit der ältesten Probe, nur gesicherte und aktive Ziele', () => {
		const { db, a, b } = mitZielen();
		expect(faelligeProbe(db, jetzt)).toBeNull();
		setze(db, a.id, {
			letzteSicherungAm: new Date(jetzt),
			letzteProbeAm: new Date(jetzt - 40 * TAG)
		});
		setze(db, b.id, {
			letzteSicherungAm: new Date(jetzt),
			letzteProbeAm: new Date(jetzt - 35 * TAG)
		});
		expect(faelligeProbe(db, jetzt)?.name).toBe('A');
		setze(db, a.id, { letzteProbeAm: new Date(jetzt - TAG) });
		expect(faelligeProbe(db, jetzt)?.name).toBe('B');
		setze(db, b.id, { aktiv: false });
		expect(faelligeProbe(db, jetzt)).toBeNull();
	});

	it('ohne Sicherungsprogramm: jedes Ziel meldet es, nie zwei Läufe gleichzeitig', async () => {
		delete process.env.RECHENSCHAFT_RESTIC;
		const { db } = mitZielen();
		const erster = sichere(db, tmpdir(), 1);
		expect(sichere(db, tmpdir(), 1)).toBe(erster);
		const e = await erster;
		expect(e.ziele).toHaveLength(2);
		expect(e.ziele.every((z) => !z.ok && /Sicherungsprogramm fehlt/.test(z.meldung))).toBe(true);
	});
});

// ------------------------------------------------------------------ Gelöschte Belege (ohne restic)

describe('gelöschte Belege im Schnappschuss', () => {
	it('eine während der Sicherung gelöschte Datei bleibt im Stand erhalten (Hardlink)', async () => {
		const { db, basis, firmaId } = await aufbau();
		const d = beleg(db, basis, firmaId, 'Beleg-waehrend-Sicherung');
		const { ordner, manifest } = erstelleSchnappschuss(db, basis, firmaId);
		entferneBeleg(db, basis, firmaId, 'ausgabe', 1, d.id, null);
		expect(existsSync(join(basis, d.pfad))).toBe(false);
		expect(readFileSync(join(ordner, d.pfad)).toString()).toBe('%PDF-1.4 Beleg-waehrend-Sicherung');
		expect(pruefeStand(db, ordner, null).fehler).toEqual([]);
		expect(manifest.dateien.some((x) => x.pfad === d.pfad.split('\\').join('/'))).toBe(true);
		rmSync(ordner, { recursive: true });
	});

	it('eine außerhalb der App gelöschte Datei: Warnung im Manifest, der Rest ist vollständig', async () => {
		const { db, basis, firmaId } = await aufbau();
		const d = beleg(db, basis, firmaId, 'Beleg-verschwunden');
		entferneAusAblage(basis, d.pfad);
		const { ordner, manifest } = erstelleSchnappschuss(db, basis, firmaId);
		expect(manifest.fehlend).toEqual([d.pfad]);
		expect(manifest.warnungen).toEqual([expect.stringMatching(/1 Datei\(en\) fehlen/)]);
		expect(pruefeStand(db, ordner, null).fehler).toEqual([]);
		rmSync(ordner, { recursive: true });
	});
});

// ------------------------------------------------------------------ mit restic (Ordnerziel)

const sperren = (ziel: string) => readdirSync(join(ziel, 'locks'));

describe.skipIf(!mitRestic)('Fehlerfälle mit restic', { timeout: 300_000 }, () => {
	beforeEach(() => {
		process.env.RECHENSCHAFT_RESTIC = programm;
	});
	afterAll(() => {
		delete g.__rechenschaftDbSchluessel;
		setzeDatenschluesselFuerTests(null);
	});

	it('Abbruch mitten im Lauf: kein halber Stand, veraltete Sperre wird beim nächsten Lauf gelöst', async () => {
		const { db, basis, firmaId } = await aufbau();
		const archiv = join(mkdtempSync(join(tmpdir(), 'rs-abbruch-')), 'archiv');
		const z = ordnerZiel(db, 'Abbruch', archiv);
		expect((await sichere(db, basis, firmaId)).ziele[0].ok).toBe(true);
		const { passwort } = einstellungen(db);
		const rz: ResticZiel = { art: 'ordner', adresse: archiv };

		// Lauf, der erst abbricht, wenn restic seine Sperre angelegt hat (wie ein Absturz mittendrin)
		async function* bisZurSperre() {
			yield randomBytes(1024 * 1024);
			// Unter Last legt restic die Sperre später an: bis zu 60 s warten
			for (let i = 0; i < 1200 && sperren(archiv).length === 0; i++)
				await new Promise((r) => setTimeout(r, 50));
			throw new Error('Abbruch (Test)');
		}
		await expect(
			restic(rz, passwort, ['backup', '--stdin', '--stdin-filename', 'x.zip', '--tag', 'abbruch'], {
				eingabe: bisZurSperre()
			})
		).rejects.toThrow(/Abbruch \(Test\)/);
		// Sperre des abgebrochenen Laufs liegt noch
		expect(sperren(archiv).length, 'restic hat keine Sperre angelegt').toBeGreaterThan(0);
		const abgebrochen = JSON.parse(
			(await restic(rz, passwort, ['snapshots', '--json', '--tag', 'abbruch'])).stdout
		);
		expect(abgebrochen).toEqual([]);

		// Nächster Lauf mit Aufräumen (braucht eine exklusive Sperre): klappt ohne Hinweis
		db.update(sicherungsZiele)
			.set({ letztesAufraeumenAm: null })
			.where(eq(sicherungsZiele.id, z.id))
			.run();
		const e = await sichere(db, basis, firmaId);
		expect(e.ziele[0]).toMatchObject({
			ok: true,
			meldung: expect.not.stringMatching(/nicht entfernt/)
		});
		expect(sperren(archiv)).toEqual([]);
		await restic(rz, passwort, ['check']);
		expect(existsSync(join(basis, STAND_ORDNER))).toBe(false);
	});

	it('Schnappschuss scheitert (z. B. Datenträger voll): Lauf als Fehler, Stand aufgeräumt, Alter bleibt', async () => {
		const { db, basis, firmaId } = await aufbau();
		const archiv = join(mkdtempSync(join(tmpdir(), 'rs-voll-')), 'archiv');
		const z = ordnerZiel(db, 'Voll', archiv);
		// Klartext-Datenbank, aber ein Datenschlüssel ist gesetzt: Die Kopie wäre unverschlüsselt,
		// also bricht der Schnappschuss ab – derselbe Weg wie ein Schreibfehler bei VACUUM INTO.
		g.__rechenschaftDbSchluessel = 'd'.repeat(64);
		try {
			const e = await sichere(db, basis, firmaId);
			expect(e.ziele[0]).toMatchObject({
				ok: false,
				meldung: expect.stringMatching(/Schnappschuss fehlgeschlagen/)
			});
		} finally {
			delete g.__rechenschaftDbSchluessel;
		}
		expect(existsSync(join(basis, STAND_ORDNER))).toBe(false);
		expect(existsSync(archiv)).toBe(false); // nichts ans Ziel geschrieben
		const nachher = db.select().from(sicherungsZiele).where(eq(sicherungsZiele.id, z.id)).get()!;
		expect(nachher.letzteSicherungAm).toBeNull();
		expect(letzteLaeufe(db, z.id, 1)[0]).toMatchObject({ ok: false, art: 'sicherung' });
	});

	it('gelöschte Belege: ältere Generation stellt sie wieder her, die neue enthält sie nicht', async () => {
		const { db, basis, firmaId } = await aufbau();
		const archiv = join(mkdtempSync(join(tmpdir(), 'rs-geloescht-')), 'archiv');
		ordnerZiel(db, 'Geloescht', archiv);
		const d = beleg(db, basis, firmaId, 'Beleg-spaeter-geloescht');
		const pfad = d.pfad.split('\\').join('/');
		expect((await sichere(db, basis, firmaId)).ziele[0].ok).toBe(true);
		entferneBeleg(db, basis, firmaId, 'ausgabe', 1, d.id, null);
		expect((await sichere(db, basis, firmaId)).ziele[0].ok).toBe(true);

		const { passwort } = einstellungen(db);
		const rz: ResticZiel = { art: 'ordner', adresse: archiv };
		const [neu, alt] = await listeGenerationen(basis, rz, passwort);
		const p = await bereiteWiederherstellungVor(db, basis, rz, passwort, 'a'.repeat(64), alt.id);
		expect(p.manifest.dateien.map((x) => x.pfad)).toContain(pfad);
		expect(readFileSync(join(basis, 'wiederherstellung-stand', pfad)).toString()).toBe(
			'%PDF-1.4 Beleg-spaeter-geloescht'
		);
		const q = await bereiteWiederherstellungVor(db, basis, rz, passwort, 'a'.repeat(64), neu.id);
		expect(q.manifest.dateien.map((x) => x.pfad)).not.toContain(pfad);
		rmSync(join(basis, 'wiederherstellung.json'));
		rmSync(join(basis, 'wiederherstellung-stand'), { recursive: true });
	});

	it('außerhalb gelöschte Datei: Sicherung läuft mit Warnung, Ampel gelb, Probe nennt den Mangel', async () => {
		const { db, basis, firmaId } = await aufbau();
		const archiv = join(mkdtempSync(join(tmpdir(), 'rs-fehlt-')), 'archiv');
		const z = ordnerZiel(db, 'Fehlt', archiv);
		const d = beleg(db, basis, firmaId, 'Beleg-verschwunden');
		entferneAusAblage(basis, d.pfad);
		const e = await sichere(db, basis, firmaId);
		expect(e.warnungen).toEqual([expect.stringMatching(/1 Datei\(en\) fehlen/)]);
		expect(e.ziele[0]).toMatchObject({ ok: true, meldung: expect.stringMatching(/fehlen/) });
		const nachher = db.select().from(sicherungsZiele).where(eq(sicherungsZiele.id, z.id)).get()!;
		expect(nachher.letzteSicherungAm).not.toBeNull();
		expect(nachher.letzterFehler).toMatch(/fehlen/);
		expect(sicherungsAmpel(db).farbe).toBe('gelb');
		// Der Export ist trotzdem da und nennt die fehlende Datei
		const { passwort } = einstellungen(db);
		const zipPfad = join(basis, 'export-aus-sicherung.zip');
		await restic({ art: 'ordner', adresse: archiv }, passwort, [
			'dump',
			'--tag',
			'export',
			'--target',
			zipPfad,
			'latest',
			'/Rechenschaft_Export.zip'
		]);
		const eintraege = leseZip(readFileSync(zipPfad));
		const manifest = JSON.parse(
			eintraege
				.find((x) => x.name === 'manifest.json')!
				.inhalt()
				.toString('utf8')
		) as { dateien: number; warnungen: string[]; hashes: Record<string, string> };
		expect(manifest.warnungen).toEqual([expect.stringMatching(/fehlt in der Ablage/)]);
		expect(manifest.dateien).toBe(Object.keys(manifest.hashes).length);
		expect(() => leseDatei(db, basis, d.id)).toThrow();
		// Probe: Der gesicherte Rest ist in Ordnung, der Mangel wird genannt
		expect(await pruefeZiel(db, basis, z.id)).toMatchObject({
			ok: true,
			meldung: expect.stringMatching(/1 Datei\(en\) fehlten schon beim Sichern/)
		});
		// Ist die Ablage wieder vollständig (hier: Datensatz entfernt), wird die Ampel wieder ruhig
		entferneBeleg(db, basis, firmaId, 'ausgabe', 1, d.id, null);
		expect((await sichere(db, basis, firmaId)).ziele[0].ok).toBe(true);
		expect(
			db.select().from(sicherungsZiele).where(eq(sicherungsZiele.id, z.id)).get()!.letzterFehler
		).toBeNull();
	});

	it('Probe prüft den Export derselben Generation', async () => {
		const { db, basis, firmaId } = await aufbau();
		const archiv = join(mkdtempSync(join(tmpdir(), 'rs-halb-')), 'archiv');
		const z = ordnerZiel(db, 'Halb', archiv);
		expect((await sichere(db, basis, firmaId)).ziele[0].ok).toBe(true);
		expect((await pruefeZiel(db, basis, z.id)).ok).toBe(true);
		// Neuer Datenstand ohne Export (z. B. Abbruch zwischen den beiden Teilen)
		const { passwort } = einstellungen(db);
		const { ordner, manifest } = erstelleSchnappschuss(db, basis, firmaId);
		await restic(
			{ art: 'ordner', adresse: archiv },
			passwort,
			[
				'backup',
				'.',
				'--host',
				'rechenschaft',
				'--tag',
				'rechenschaft',
				'--tag',
				`gen:${manifest.generation}`,
				'--tag',
				'daten'
			],
			{ cwd: ordner }
		);
		rmSync(ordner, { recursive: true });
		const r = await pruefeZiel(db, basis, z.id);
		expect(r).toMatchObject({
			ok: false,
			meldung: expect.stringMatching(/Export in offenen Formaten fehlt/)
		});
	});

	it('Schlüsseltausch: jede Generation öffnet nur mit ihrem Schlüssel, das Notfallblatt muss neu bestätigt werden', async () => {
		const ka = randomBytes(32).toString('hex');
		const kb = randomBytes(32).toString('hex');
		const archiv = join(mkdtempSync(join(tmpdir(), 'rs-tausch-')), 'archiv');

		// Bestand A mit Schlüssel A, im Schlüsselbund-Modus
		g.__rechenschaftDbSchluessel = ka;
		setzeDatenschluesselFuerTests(ka);
		const a = await aufbau(ka);
		ordnerZiel(a.db, 'Tausch', archiv);
		bestaetigeNotfallblatt(a.db);
		expect((await sichere(a.db, a.basis, a.firmaId)).ziele[0].ok).toBe(true);
		// Wechsel auf Anwendungspasswort: Die Passwortdatei kommt in die Sicherung, der Schlüssel bleibt
		writeFileSync(join(a.basis, 'passwort.json'), JSON.stringify({ test: true }));
		expect((await sichere(a.db, a.basis, a.firmaId)).ziele[0].ok).toBe(true);
		expect(notfallblattAktuell(a.db)).toBe(true);
		const { passwort } = einstellungen(a.db);

		// Neuer Datenschlüssel B (z. B. neu angelegter Bestand), gleiches Archiv und Passwort
		g.__rechenschaftDbSchluessel = kb;
		setzeDatenschluesselFuerTests(kb);
		expect(notfallblattAktuell(a.db)).toBe(false); // gedrucktes Blatt passt nicht mehr
		const b = await aufbau(kb);
		einstellungen(b.db); // legt die Zeile an, die dann das Passwort von A bekommt
		b.db
			.update(sicherungEinstellungen)
			.set({ passwort })
			.where(eq(sicherungEinstellungen.id, 1))
			.run();
		const zb = ordnerZiel(b.db, 'Tausch', archiv);
		expect((await sichere(b.db, b.basis, b.firmaId)).ziele[0]).toMatchObject({ ok: true });

		const rz: ResticZiel = { art: 'ordner', adresse: archiv };
		const [genB, genA2, genA1] = await listeGenerationen(b.basis, rz, passwort);
		const ziel = mkdtempSync(join(tmpdir(), 'rs-tausch-neu-'));
		// Frischer Rechner: noch kein Bestand, aber derselbe Treiber wie die App (SQLite mit Verschlüsselung)
		const leer = oeffneDatenbank(':memory:', 'drizzle', { treiber: Cipher });
		const versuch = (s: string, id: string) =>
			bereiteWiederherstellungVor(leer, ziel, rz, passwort, s, id).finally(() => {
				rmSync(join(ziel, 'wiederherstellung.json'), { force: true });
				rmSync(join(ziel, 'wiederherstellung-stand'), { recursive: true, force: true });
			});
		await expect(versuch(kb, genA1.id)).rejects.toThrow(/schlüssel passt nicht/i);
		await expect(versuch(ka, genB.id)).rejects.toThrow(/schlüssel passt nicht/i);
		expect((await versuch(ka, genA1.id)).fehler).toEqual([]);
		expect((await versuch(kb, genB.id)).fehler).toEqual([]);
		// Passwortdatei aus der Sicherung wird nicht übernommen (Schlüssel kommt in den neuen Schlüsselbund)
		await bereiteWiederherstellungVor(leer, ziel, rz, passwort, ka, genA2.id);
		expect(existsSync(join(ziel, 'wiederherstellung-stand', 'passwort.json'))).toBe(false);
		expect(existsSync(join(ziel, 'wiederherstellung-stand', 'rechenschaft.db'))).toBe(true);
		// Probe mit dem aktuellen Schlüssel prüft den neuesten Stand (B)
		expect((await pruefeZiel(b.db, b.basis, zb.id)).ok).toBe(true);
		a.db.$client.close();
		b.db.$client.close();
	});
});
