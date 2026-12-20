import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { oeffneDatenbank, type DB } from './db/oeffnen';
import { sicherungsZiele } from './db/schema';
import { entferneBeleg } from './belege';
import { entferneAusAblage } from './dateien';
import { fehlerArt, restic, type ResticZiel } from './resticAufruf';
import {
	faelligeZiele,
	protokolliereLauf,
	sichere,
	sicherungLaeuft,
	sicherungsAmpel,
	sicherungVorBeendenNoetig
} from './sicherung';
import { erstelleSchnappschuss } from './schnappschuss';
import { faelligeProbe, pruefeStand } from './wiederherstellung';

import { aufbau, beleg, ordnerZiel } from './sicherung.testhilfe';

/**
 * Fehlerfälle der Datensicherung (Plan S4, Prüfberichte 23.11.2026): restic-Exitcodes, Abbruch,
 * voller Datenträger, ausstehende Sicherung, Schlüsseltausch und gelöschte Belege.
 */

const resticVorher = process.env.RECHENSCHAFT_RESTIC;

afterEach(() => {
	if (resticVorher === undefined) delete process.env.RECHENSCHAFT_RESTIC;
	else process.env.RECHENSCHAFT_RESTIC = resticVorher;
});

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
	const lauf = (db: DB, zielId: number, ok: boolean, vorMs: number) =>
		protokolliereLauf(db, {
			art: 'sicherung',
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
		// Eben gescheitert: erneut versuchen, auch wenn die letzte gute Sicherung noch jung ist
		lauf(db, a.id, false, 5 * 60_000);
		expect(sicherungVorBeendenNoetig(db, jetzt)).toBe(true);
		lauf(db, a.id, true, 60_000);
		expect(sicherungVorBeendenNoetig(db, jetzt)).toBe(false);
	});

	it('Ampel: rot ohne Ziel oder ohne Sicherung, gelb bei Fehler, Alter oder fehlender Probe, sonst grün', () => {
		const leer = oeffneDatenbank(':memory:');
		expect(sicherungsAmpel(leer, jetzt).farbe).toBe('rot');
		const { db, a, b } = mitZielen();
		setze(db, a.id, { letzteSicherungAm: new Date(jetzt - STUNDE) });
		expect(sicherungsAmpel(db, jetzt)).toMatchObject({
			farbe: 'rot',
			text: expect.stringMatching(/„B“: Noch nie gesichert/)
		});
		setze(db, b.id, { letzteSicherungAm: new Date(jetzt - 2 * STUNDE) });
		expect(sicherungsAmpel(db, jetzt)).toMatchObject({
			farbe: 'gelb',
			text: expect.stringMatching(/Noch keine Wiederherstellungsprobe/)
		});
		// Jedes aktive Ziel braucht seine eigene Probe – die von A sagt nichts über B
		setze(db, a.id, { letzteProbeAm: new Date(jetzt - 5 * TAG) });
		expect(sicherungsAmpel(db, jetzt)).toMatchObject({
			farbe: 'gelb',
			text: expect.stringMatching(/„B“: Noch keine Wiederherstellungsprobe/)
		});
		setze(db, b.id, { letzteProbeAm: new Date(jetzt - 50 * TAG) });
		expect(sicherungsAmpel(db, jetzt).text).toMatch(/„B“.*überfällig/);
		setze(db, b.id, { letzteProbeAm: new Date(jetzt - 5 * TAG) });
		expect(sicherungsAmpel(db, jetzt).farbe).toBe('gruen');
		// Nicht bestandene Probe: rot, auch wenn eine ältere bestanden wurde
		setze(db, b.id, { probeFehler: 'Prüfsumme weicht ab' });
		expect(sicherungsAmpel(db, jetzt)).toMatchObject({
			farbe: 'rot',
			text: expect.stringMatching(/„B“.*probe ist fehlgeschlagen/)
		});
		setze(db, b.id, { aktiv: false });
		expect(sicherungsAmpel(db, jetzt).farbe).toBe('gruen');
		setze(db, b.id, { aktiv: true, probeFehler: null });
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

	it('gescheiterte Probe: erst nach einem Tag erneut, und andere Ziele kommen vorher dran', () => {
		const { db, a, b } = mitZielen();
		for (const z of [a, b]) setze(db, z.id, { letzteSicherungAm: new Date(jetzt) });
		const scheitert = (id: number, zeit: number) =>
			setze(db, id, { letzterProbeVersuchAm: new Date(zeit), probeFehler: 'defekt' });
		expect(faelligeProbe(db, jetzt)?.name).toBe('A');
		scheitert(a.id, jetzt);
		expect(faelligeProbe(db, jetzt + 15 * 60_000)?.name).toBe('B');
		scheitert(b.id, jetzt + 15 * 60_000);
		expect(faelligeProbe(db, jetzt + 30 * 60_000)).toBeNull();
		expect(faelligeProbe(db, jetzt + 25 * STUNDE)?.name).toBe('A');
		// Früher bestanden, zuletzt durchgefallen: nicht erst in 30 Tagen wieder prüfen
		setze(db, a.id, { aktiv: false });
		setze(db, b.id, { letzteProbeAm: new Date(jetzt - 2 * TAG) });
		expect(faelligeProbe(db, jetzt + 25 * STUNDE)?.name).toBe('B');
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

	it('während ein Lauf für A läuft, geht ein Auftrag für B oder alle nicht verloren', async () => {
		delete process.env.RECHENSCHAFT_RESTIC;
		const { db, a, b } = mitZielen();
		const nurA = sichere(db, tmpdir(), 1, [a.id]);
		const nurB = sichere(db, tmpdir(), 1, [b.id]);
		const alle = sichere(db, tmpdir(), 1);
		expect(sicherungLaeuft()).toBe(true);
		expect((await nurA).ziele.map((z) => z.name)).toEqual(['A']);
		expect((await nurB).ziele.map((z) => z.name)).toEqual(['B']);
		expect((await alle).ziele.map((z) => z.name)).toEqual(['A', 'B']);
		expect(sicherungLaeuft()).toBe(false);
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
