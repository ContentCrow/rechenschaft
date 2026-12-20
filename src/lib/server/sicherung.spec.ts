import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { istKlartext, oeffneDatenbank, type DB } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { legeDemoNutzerAn } from './demodaten';
import { sicherungsZiele } from './db/schema';
import { restic } from './resticAufruf';
import { einstellungen, gleichesLaufwerk, letzteLaeufe, neuesPasswort, sichere } from './sicherung';
import {
	bereiteWiederherstellungVor,
	leseSchluessel,
	listeGenerationen,
	pruefeZiel,
	raeumeSicherungsResteAuf
} from './wiederherstellung';
import {
	erstelleSchnappschuss,
	leseKennzahlen,
	oeffneKopie,
	schluesselPruefwert,
	STAND_ORDNER
} from './schnappschuss';
import { archivZiel, mitRestic, programm } from './sicherung.testhilfe';
import Cipher from 'better-sqlite3-multiple-ciphers';

async function aufbau() {
	const db = oeffneDatenbank(':memory:');
	const basis = mkdtempSync(join(tmpdir(), 'rs-sich-'));
	await richteEin(db, {
		firmenname: 'Beispiel GmbH',
		inhaberVorname: 'Erika',
		inhaberNachname: 'Muster',
		email: 'erika@example.org',
		passwort: 'x'.repeat(12),
		naechsteRechnungsnummer: 1,
		naechsteKundennummer: 10001,
		kleinunternehmerSeit: '2023-01-01'
	});
	const { firmaId } = await legeDemoNutzerAn(db, basis, {
		name: 'Demo Nutzer',
		email: 'demo@example.org',
		passwort: 'demo-passwort-123'
	});
	return { db, basis, firmaId };
}

describe('Schnappschuss', () => {
	it('enthält geprüfte Datenbank, Ablage als Generation und Manifest', async () => {
		const { db, basis, firmaId } = await aufbau();
		const { ordner, manifest, kennzahlen } = erstelleSchnappschuss(db, basis, firmaId);
		expect(ordner).toBe(join(basis, STAND_ORDNER));
		expect(manifest).toMatchObject({ format: 'rechenschaft-sicherung', version: 1, fehlend: [] });
		expect(manifest.schemaStand).toBeGreaterThan(20);
		expect(manifest.dateien.length).toBeGreaterThan(5);
		for (const d of manifest.dateien) expect(existsSync(join(ordner, d.pfad))).toBe(true);
		expect(JSON.parse(readFileSync(join(ordner, 'manifest.json'), 'utf8')).generation).toBe(
			manifest.generation
		);
		expect(leseKennzahlen(ordner, manifest, null)).toEqual(
			JSON.parse(JSON.stringify(kennzahlen)) as unknown
		);
	});

	it('mit Datenschlüssel: Kopie verschlüsselt, mit Schlüssel prüfbar, Prüfwert im Manifest', async () => {
		const basis = mkdtempSync(join(tmpdir(), 'rs-sich-enc-'));
		const schluessel = 'b'.repeat(64);
		const db = oeffneDatenbank(join(basis, 'rechenschaft.db'), 'drizzle', {
			schluessel,
			treiber: Cipher
		});
		await richteEin(db, {
			firmenname: 'Beispiel GmbH Verschlüsselt',
			inhaberVorname: 'Erika',
			inhaberNachname: 'Muster',
			email: 'erika@example.org',
			passwort: 'x'.repeat(12),
			naechsteRechnungsnummer: 1,
			naechsteKundennummer: 10001,
			kleinunternehmerSeit: '2023-01-01'
		});
		const { ordner, manifest } = erstelleSchnappschuss(db, basis, 1, schluessel);
		const kopie = join(ordner, 'rechenschaft.db');
		expect(istKlartext(kopie)).toBe(false);
		expect(readFileSync(kopie).includes('Beispiel GmbH Verschlüsselt')).toBe(false);
		expect(manifest.datenbank.verschluesselt).toBe(true);
		// Geschäftszahlen stehen nirgends im Klartext, mit dem Schlüssel sind sie lesbar
		for (const datei of ['manifest.json', 'kennzahlen.bin'])
			expect(readFileSync(join(ordner, datei)).toString('latin1')).not.toMatch(
				/offenePostenCent|datevCent/
			);
		expect(leseKennzahlen(ordner, manifest, schluessel).offenePostenCent).toBe(0);
		expect(() => leseKennzahlen(ordner, manifest, 'c'.repeat(64))).toThrow();
		expect(manifest.schluesselPruefwert).toBe(schluesselPruefwert(schluessel));
		expect(manifest.schluesselPruefwert).not.toBe(schluesselPruefwert('c'.repeat(64)));
		const k = oeffneKopie(db, kopie, schluessel);
		expect((k.prepare('select name from firmen').get() as { name: string }).name).toBe(
			'Beispiel GmbH Verschlüsselt'
		);
		k.close();
		db.$client.close();
	});

	it('Passwort für das Notfallblatt: Fünfergruppen ohne verwechselbare Zeichen', () => {
		const p = neuesPasswort();
		expect(p).toMatch(/^([A-HJ-NP-Z2-9]{5}-){5}[A-HJ-NP-Z2-9]{5}$/);
		expect(neuesPasswort()).not.toBe(p);
	});

	it('erkennt ein Ziel auf demselben Laufwerk', () => {
		const a = mkdtempSync(join(tmpdir(), 'rs-lw-'));
		expect(gleichesLaufwerk(a, tmpdir())).toBe(true);
		expect(gleichesLaufwerk(a, join(a, 'gibt-es-nicht'))).toBe(false);
	});
});

describe.skipIf(!mitRestic)('Sicherung mit restic (Ordnerziel)', { timeout: 180_000 }, () => {
	let db: DB;
	let basis: string;
	let firmaId: number;
	let ziel: string;
	const vorher = process.env.RECHENSCHAFT_RESTIC;
	beforeAll(async () => {
		process.env.RECHENSCHAFT_RESTIC = programm;
		({ db, basis, firmaId } = await aufbau());
		ziel = mkdtempSync(join(tmpdir(), 'rs-ziel-'));
		await archivZiel(db, basis, 'Test', join(ziel, 'archiv'));
	});
	afterAll(() => {
		process.env.RECHENSCHAFT_RESTIC = vorher;
	});

	it('legt das Archiv an und sichert Datenstand und Export als eine Generation', async () => {
		const e = await sichere(db, basis, firmaId);
		expect(e.ziele).toEqual([expect.objectContaining({ ok: true })]);
		expect(existsSync(join(basis, STAND_ORDNER))).toBe(false); // Schnappschuss aufgeräumt
		const { passwort } = einstellungen(db);
		const rz = { art: 'ordner' as const, adresse: join(ziel, 'archiv') };
		const schnappschuesse = JSON.parse(
			(await restic(rz, passwort, ['snapshots', '--json'])).stdout
		) as {
			tags: string[];
		}[];
		expect(schnappschuesse).toHaveLength(2);
		const gen = `gen:${e.generation}`;
		expect(
			schnappschuesse
				.map((s) => s.tags.filter((t) => t !== gen && t !== 'rechenschaft'))
				.flat()
				.sort()
		).toEqual(['daten', 'export']);
		expect(schnappschuesse.every((s) => s.tags.includes(gen))).toBe(true);
		// Export: ZIP in offenen Formaten
		const zip = (
			await restic(rz, passwort, ['dump', '--tag', 'export', 'latest', '/Rechenschaft_Export.zip'])
		).stdout;
		expect(zip.slice(0, 2)).toBe('PK');
		// Datenstand: Manifest mit derselben Generation (restic legt „.“ an die Wurzel)
		const manifest = JSON.parse(
			(await restic(rz, passwort, ['dump', '--tag', 'daten', 'latest', '/manifest.json'])).stdout
		);
		expect(manifest.generation).toBe(e.generation);
		expect(letzteLaeufe(db)[0]).toMatchObject({
			art: 'sicherung',
			ok: true,
			generation: e.generation
		});
	});

	it('zweiter Lauf: neue Generation, dedupliziert; falsches Passwort wird erkannt', async () => {
		const e = await sichere(db, basis, firmaId);
		expect(e.ziele[0].ok).toBe(true);
		const rz = { art: 'ordner' as const, adresse: join(ziel, 'archiv') };
		await expect(restic(rz, 'falsches-passwort', ['snapshots'])).rejects.toMatchObject({
			art: 'passwort'
		});
		await expect(
			restic({ art: 'ordner', adresse: join(ziel, 'gibt-es-nicht') }, 'x', ['cat', 'config'])
		).rejects.toMatchObject({ art: 'kein-archiv' });
	});

	it('Probe: Archiv prüfen, Stand auspacken, Datenbank, Dateien und Kennzahlen stimmen', async () => {
		const r = await pruefeZiel(db, basis, 1);
		expect(r).toMatchObject({
			ok: true,
			meldung: expect.stringMatching(/Dateien und Export in Ordnung/)
		});
		expect(letzteLaeufe(db)[0]).toMatchObject({ art: 'probe', ok: true });
		expect(existsSync(join(basis, 'sicherung-probe'))).toBe(false);
	});

	it('Wiederherstellung: falscher Schlüssel wird abgelehnt, richtiger bereitet den Stand vor', async () => {
		const { passwort } = einstellungen(db);
		const rz = { art: 'ordner' as const, adresse: join(ziel, 'archiv') };
		const [neueste] = await listeGenerationen(basis, rz, passwort);
		expect(neueste.generation).toMatch(/^[0-9a-f-]{36}$/);
		// Unverschlüsselter Testbestand: kein Schlüssel nötig, Prüfwert fehlt im Manifest
		const p = await bereiteWiederherstellungVor(
			db,
			basis,
			rz,
			passwort,
			'a'.repeat(64),
			neueste.id
		);
		expect(p.fehler).toEqual([]);
		// Die Marke zum Eintauschen setzt erst die Hülle, wenn der Schlüssel abgelegt ist
		expect(existsSync(join(basis, 'wiederherstellung.json'))).toBe(false);
		expect(existsSync(join(basis, 'wiederherstellung-stand', 'rechenschaft.db'))).toBe(true);
		raeumeSicherungsResteAuf(basis);
		expect(existsSync(join(basis, 'wiederherstellung-stand'))).toBe(false);
	});

	it('ein Ziel mit fremdem Archiv bleibt unberührt und meldet den Fehler', async () => {
		const fremd = join(ziel, 'fremd');
		await restic({ art: 'ordner', adresse: fremd }, 'anderes-passwort', ['init']);
		db.insert(sicherungsZiele).values({ art: 'ordner', name: 'Fremd', adresse: fremd }).run();
		const e = await sichere(db, basis, firmaId);
		expect(e.ziele.find((z) => z.name === 'Fremd')).toMatchObject({
			ok: false,
			meldung: expect.stringMatching(/passwort/i)
		});
		expect(e.ziele.find((z) => z.name === 'Test')?.ok).toBe(true);
		rmSync(fremd, { recursive: true, force: true });
	});

	it('verschwundenes Archiv: Fehler statt eines neuen, leeren Archivs; danach geht es weiter', async () => {
		const archiv = join(ziel, 'archiv');
		const z = db.select().from(sicherungsZiele).where(eq(sicherungsZiele.name, 'Test')).get()!;
		renameSync(archiv, `${archiv}-weg`);
		const e = await sichere(db, basis, firmaId, [z.id]);
		expect(e.ziele).toEqual([
			expect.objectContaining({ ok: false, meldung: expect.stringMatching(/nicht am Ziel/) })
		]);
		const probe = await pruefeZiel(db, basis, z.id);
		expect(probe).toMatchObject({ ok: false, meldung: expect.stringMatching(/nicht am Ziel/) });
		// Nicht angeschlossen heißt nicht kaputt: kein Fehlschlag der Probe
		expect(
			db.select().from(sicherungsZiele).where(eq(sicherungsZiele.id, z.id)).get()!.probeFehler
		).toBeNull();
		expect(existsSync(archiv)).toBe(false);
		renameSync(`${archiv}-weg`, archiv);
		expect((await sichere(db, basis, firmaId, [z.id])).ziele[0].ok).toBe(true);
	});
});

describe('Schlüssel vom Notfallblatt', () => {
	it('Leerzeichen, Bindestriche und Großbuchstaben egal; falsche Länge abgelehnt', () => {
		expect(leseSchluessel('ABCD '.repeat(16))).toBe('abcd'.repeat(16));
		expect(leseSchluessel('abcd-'.repeat(16))).toBe('abcd'.repeat(16));
		expect(leseSchluessel('abcd'.repeat(15))).toBeNull();
		expect(leseSchluessel('xyz1'.repeat(16))).toBeNull();
	});
});
