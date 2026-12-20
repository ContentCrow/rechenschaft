import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sicherungsZiele } from './db/schema';
import { entferneBeleg } from './belege';
import { entferneAusAblage, leseDatei } from './dateien';
import { setzeDatenschluesselFuerTests } from './dateiKrypto';
import { leseZip } from './zipLesen';
import { restic, type ResticZiel } from './resticAufruf';
import { einstellungen, letzteLaeufe, sichere, sicherungsAmpel } from './sicherung';
import { erstelleSchnappschuss } from './schnappschuss';
import { brichProbenAb, laufendeProben, listeGenerationen, pruefeZiel } from './wiederherstellung';
import { kennzahlen } from './kennzahlen';
import { erfasseZahlung, listeRechnungen } from './rechnungen';
import { vollExportStrom, type Manifest } from './vollexport';
import { aufbau, beleg, mitRestic, archivZiel, programm } from './sicherung.testhilfe';

/** Wiederherstellungsprobe und gemeinsame Generation mit dem echten restic (ADR 0012) */
const g = globalThis as { __rechenschaftDbSchluessel?: string };
const resticVorher = process.env.RECHENSCHAFT_RESTIC;

afterEach(() => {
	if (resticVorher === undefined) delete process.env.RECHENSCHAFT_RESTIC;
	else process.env.RECHENSCHAFT_RESTIC = resticVorher;
});

describe.skipIf(!mitRestic)('Probe mit restic', { timeout: 300_000 }, () => {
	beforeEach(() => {
		process.env.RECHENSCHAFT_RESTIC = programm;
	});
	afterAll(() => {
		delete g.__rechenschaftDbSchluessel;
		setzeDatenschluesselFuerTests(null);
	});

	it('außerhalb gelöschte Datei: Sicherung läuft mit Warnung, Ampel gelb, Probe nennt den Mangel', async () => {
		const { db, basis, firmaId } = await aufbau();
		const archiv = join(mkdtempSync(join(tmpdir(), 'rs-fehlt-')), 'archiv');
		const z = await archivZiel(db, basis, 'Fehlt', archiv);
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

	it('Änderungen während der Sicherung: Datenstand und Export bleiben derselbe Stand', async () => {
		const { db, basis, firmaId } = await aufbau();
		const archiv = join(mkdtempSync(join(tmpdir(), 'rs-gleich-')), 'archiv');
		const z = await archivZiel(db, basis, 'Gleich', archiv);
		const offen = listeRechnungen(db, firmaId).find((r) => r.status === 'offen' && r.nummer)!;
		const vorher = kennzahlen(db, firmaId).offenePostenCent;
		const p = sichere(db, basis, firmaId);
		// Der Schnappschuss entsteht sofort; die Zahlung kommt, während restic noch schreibt
		await Promise.resolve();
		erfasseZahlung(
			db,
			firmaId,
			offen.id,
			{ datum: '2026-11-02', betragCent: 100, notiz: '' },
			null
		);
		const e = await p;
		expect(e.ziele[0].ok).toBe(true);
		expect(kennzahlen(db, firmaId).offenePostenCent).toBe(vorher - 100);
		const { passwort } = einstellungen(db);
		const zip = join(basis, 'gleich.zip');
		await restic({ art: 'ordner', adresse: archiv }, passwort, [
			'dump',
			'--tag',
			'export',
			'--target',
			zip,
			'latest',
			'/Rechenschaft_Export.zip'
		]);
		const manifest = JSON.parse(
			leseZip(readFileSync(zip))
				.find((x) => x.name === 'manifest.json')!
				.inhalt()
				.toString('utf8')
		) as Manifest;
		expect(manifest.kennzahlen!.offenePostenCent).toBe(vorher);
		expect(manifest.generation).toBe(e.generation);
		expect(await pruefeZiel(db, basis, z.id)).toMatchObject({ ok: true });
		// Alter der Sicherung zählt ab dem Schnappschuss, nicht ab dem Ende des Hochladens
		const nachher = db.select().from(sicherungsZiele).where(eq(sicherungsZiele.id, z.id)).get()!;
		expect(nachher.letzteSicherungAm!.getTime()).toBeLessThanOrEqual(
			letzteLaeufe(db, z.id, 20)
				.find((l) => l.art === 'sicherung')!
				.ende!.getTime()
		);
	});

	it('Probe liest den Export: fremder oder beschädigter Inhalt fällt auf', async () => {
		const { db, basis, firmaId } = await aufbau();
		const archiv = join(mkdtempSync(join(tmpdir(), 'rs-export-')), 'archiv');
		const z = await archivZiel(db, basis, 'Export', archiv);
		expect((await sichere(db, basis, firmaId)).ziele[0].ok).toBe(true);
		const { passwort } = einstellungen(db);
		const rz: ResticZiel = { art: 'ordner', adresse: archiv };
		// Zur richtigen Kennung ein Export mit anderem Inhalt: der Name allein genügt nicht
		const [{ generation }] = await listeGenerationen(basis, rz, passwort);
		const ersetze = (eingabe: Buffer) =>
			restic(
				rz,
				passwort,
				[
					'backup',
					'--stdin',
					'--stdin-filename',
					'Rechenschaft_Export.zip',
					'--host',
					'rechenschaft',
					'--tag',
					`rechenschaft`,
					'--tag',
					`gen:${generation}`,
					'--tag',
					'export'
				],
				{ eingabe }
			);
		const offen = listeRechnungen(db, firmaId).find((r) => r.status === 'offen' && r.nummer)!;
		erfasseZahlung(
			db,
			firmaId,
			offen.id,
			{ datum: '2026-11-02', betragCent: 100, notiz: '' },
			null
		);
		await ersetze(Buffer.concat([...vollExportStrom(db, basis, firmaId, generation!).teile]));
		expect(await pruefeZiel(db, basis, z.id)).toMatchObject({
			ok: false,
			meldung: expect.stringMatching(/Export weicht vom Datenstand ab: .*zahlungen/)
		});
		const ziel2 = db.select().from(sicherungsZiele).where(eq(sicherungsZiele.id, z.id)).get()!;
		expect(ziel2).toMatchObject({ letzteProbeAm: null, probeFehler: expect.any(String) });
		expect(sicherungsAmpel(db).farbe).toBe('rot');
		await ersetze(Buffer.from('PK kein echtes Archiv'));
		expect(await pruefeZiel(db, basis, z.id)).toMatchObject({
			ok: false,
			meldung: expect.stringMatching(/Export ist (beschädigt|unvollständig)/)
		});
		// Nächste Sicherung ist wieder in Ordnung, die Probe hebt den Fehler auf
		expect((await sichere(db, basis, firmaId)).ziele[0].ok).toBe(true);
		expect(await pruefeZiel(db, basis, z.id)).toMatchObject({ ok: true });
		expect(
			db.select().from(sicherungsZiele).where(eq(sicherungsZiele.id, z.id)).get()!.probeFehler
		).toBeNull();
	});

	it('Probe abbrechen (Beenden): kein Fehlschlag, keine Reste, die Sicherung läuft danach', async () => {
		const { db, basis, firmaId } = await aufbau();
		const archiv = join(mkdtempSync(join(tmpdir(), 'rs-probeab-')), 'archiv');
		const z = await archivZiel(db, basis, 'Abbruch', archiv);
		expect((await sichere(db, basis, firmaId)).ziele[0].ok).toBe(true);
		const probe = pruefeZiel(db, basis, z.id);
		expect(pruefeZiel(db, basis, z.id)).toBe(probe);
		expect(laufendeProben()).toEqual([z.id]);
		await new Promise((r) => setTimeout(r, 50));
		brichProbenAb();
		const e = await sichere(db, basis, firmaId);
		expect(await probe).toMatchObject({ ok: false, abgebrochen: true });
		expect(e.ziele[0].ok).toBe(true);
		expect(existsSync(join(basis, 'sicherung-probe'))).toBe(false);
		expect(
			db.select().from(sicherungsZiele).where(eq(sicherungsZiele.id, z.id)).get()!
		).toMatchObject({ letzterProbeVersuchAm: null, probeFehler: null });
	});

	it('Probe prüft den Export derselben Generation', async () => {
		const { db, basis, firmaId } = await aufbau();
		const archiv = join(mkdtempSync(join(tmpdir(), 'rs-halb-')), 'archiv');
		const z = await archivZiel(db, basis, 'Halb', archiv);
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
});
