import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import Cipher from 'better-sqlite3-multiple-ciphers';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { sicherungEinstellungen, sicherungsZiele } from './db/schema';
import { entferneBeleg } from './belege';
import { setzeDatenschluesselFuerTests } from './dateiKrypto';
import { restic, type ResticZiel } from './resticAufruf';
import { einstellungen, letzteLaeufe, sichere } from './sicherung';
import { STAND_ORDNER } from './schnappschuss';
import { bereiteWiederherstellungVor, listeGenerationen, pruefeZiel } from './wiederherstellung';
import { bestaetigeNotfallblatt, notfallblattAktuell } from './notfallblatt';
import { aufbau, beleg, mitRestic, archivZiel, ordnerZiel, programm } from './sicherung.testhilfe';

/** Fehlerfälle der Datensicherung mit dem echten restic: Abbruch, voll, gelöschte Belege, Schlüsseltausch */
const g = globalThis as { __rechenschaftDbSchluessel?: string };
const resticVorher = process.env.RECHENSCHAFT_RESTIC;

afterEach(() => {
	if (resticVorher === undefined) delete process.env.RECHENSCHAFT_RESTIC;
	else process.env.RECHENSCHAFT_RESTIC = resticVorher;
});

/** Fertige Sperren; restic schreibt sie erst als „<Kennung>-tmp-<Zahl>“ und benennt dann um */
const sperren = (ziel: string) =>
	readdirSync(join(ziel, 'locks')).filter((name) => !name.includes('-tmp-'));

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
		const z = await archivZiel(db, basis, 'Abbruch', archiv);
		expect((await sichere(db, basis, firmaId)).ziele[0].ok).toBe(true);
		const { passwort } = einstellungen(db);
		const rz: ResticZiel = { art: 'ordner', adresse: archiv };

		// Lauf, der erst abbricht, wenn restic seine Sperre angelegt hat (wie ein Absturz mittendrin)
		const sperre = { name: '', inhalt: Buffer.alloc(0) };
		async function* bisZurSperre() {
			yield randomBytes(1024 * 1024);
			// Unter Last legt restic die Sperre später an: bis zu 60 s warten
			for (let i = 0; i < 1200 && sperren(archiv).length === 0; i++)
				await new Promise((r) => setTimeout(r, 50));
			[sperre.name] = sperren(archiv);
			if (sperre.name) sperre.inhalt = readFileSync(join(archiv, 'locks', sperre.name));
			throw new Error('Abbruch (Test)');
		}
		await expect(
			restic(rz, passwort, ['backup', '--stdin', '--stdin-filename', 'x.zip', '--tag', 'abbruch'], {
				eingabe: bisZurSperre()
			})
		).rejects.toThrow(/Abbruch \(Test\)/);
		expect(sperre.name, 'restic hat keine Sperre angelegt').toBeTruthy();
		// Windows beendet hart, die Sperre bleibt liegen. Unter Linux und macOS räumt restic sie bei
		// SIGTERM selbst weg; zurückgelegt sieht es dort aus wie nach einem Stromausfall.
		if (!sperren(archiv).length) writeFileSync(join(archiv, 'locks', sperre.name), sperre.inhalt);
		expect(sperren(archiv)).toEqual([sperre.name]);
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
		await archivZiel(db, basis, 'Geloescht', archiv);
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
		rmSync(join(basis, 'wiederherstellung-stand'), { recursive: true });
	});

	it('Schlüsseltausch: jede Generation öffnet nur mit ihrem Schlüssel, das Notfallblatt muss neu bestätigt werden', async () => {
		const ka = randomBytes(32).toString('hex');
		const kb = randomBytes(32).toString('hex');
		const archiv = join(mkdtempSync(join(tmpdir(), 'rs-tausch-')), 'archiv');

		// Bestand A mit Schlüssel A, im Schlüsselbund-Modus
		g.__rechenschaftDbSchluessel = ka;
		setzeDatenschluesselFuerTests(ka);
		const a = await aufbau(ka);
		await archivZiel(a.db, a.basis, 'Tausch', archiv);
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
		const zb = await archivZiel(b.db, b.basis, 'Tausch', archiv);
		expect((await sichere(b.db, b.basis, b.firmaId)).ziele[0]).toMatchObject({ ok: true });

		const rz: ResticZiel = { art: 'ordner', adresse: archiv };
		const [genB, genA2, genA1] = await listeGenerationen(b.basis, rz, passwort);
		const ziel = mkdtempSync(join(tmpdir(), 'rs-tausch-neu-'));
		// Frischer Rechner: noch kein Bestand, aber derselbe Treiber wie die App (SQLite mit Verschlüsselung)
		const leer = oeffneDatenbank(':memory:', 'drizzle', { treiber: Cipher });
		const versuch = (s: string, id: string) =>
			bereiteWiederherstellungVor(leer, ziel, rz, passwort, s, id).finally(() => {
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
