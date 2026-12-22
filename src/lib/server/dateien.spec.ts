import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
	ablagePfad,
	entferneAusAblage,
	leseDatei,
	pfadInAblage,
	schreibeAufPlatte
} from './dateien';
import { dateien, rechnungen } from './db/schema';
import { aufbau, beleg } from './sicherung.testhilfe';

const posix = (p: string) => p.split(sep).join('/');

const basis = () => {
	const b = mkdtempSync(join(tmpdir(), 'rs-ablage-'));
	mkdirSync(join(b, 'dateien'), { recursive: true });
	return b;
};

describe('Ablage', () => {
	it('schreibt nur bekannte Dateiarten, unter neutralem Namen', () => {
		const b = basis();
		const rel = schreibeAufPlatte(
			b,
			'beleg',
			'Rechnung Erika Muster 2026.PDF',
			Buffer.from('x'),
			2026
		);
		expect(posix(rel)).toMatch(/^dateien\/beleg\/2026\/[0-9a-f-]{36}\.pdf$/);
		expect(rel).not.toMatch(/Muster/);
		for (const art of ['../../ausserhalb', 'beleg/../../x', '', 'unbekannt'])
			expect(() => schreibeAufPlatte(b, art, 'a.pdf', Buffer.from('x'))).toThrow(/Dateiart/);
		expect(readdirSync(b)).toEqual(['dateien']);
	});

	it('ungewöhnliche Endungen und Jahre werden entschärft', () => {
		const b = basis();
		const rel = posix(schreibeAufPlatte(b, 'beleg', 'x.p/../df', Buffer.from('x'), -5));
		expect(rel).toMatch(new RegExp(`^dateien/beleg/${new Date().getFullYear()}/[0-9a-f-]{36}$`));
	});

	it('Pfade nur innerhalb von dateien/ – kein Präfix-Trick, kein Ausbruch', () => {
		const b = basis();
		expect(pfadInAblage(b, 'dateien/beleg/2026/a.pdf')).toBe(
			join(b, 'dateien', 'beleg', '2026', 'a.pdf')
		);
		for (const p of [
			'dateien2/a.pdf',
			'../a.pdf',
			'dateien/../rechenschaft.db',
			'dateien',
			'/etc/passwd'
		])
			expect(() => pfadInAblage(b, p)).toThrow(/Ungültiger Dateipfad/);
		// Löschen außerhalb wird still übergangen
		writeFileSync(join(b, 'rechenschaft.db'), 'db');
		entferneAusAblage(b, 'dateien/../rechenschaft.db');
		expect(existsSync(join(b, 'rechenschaft.db'))).toBe(true);
	});

	it('Symlink aus der Ablage heraus wird abgelehnt', () => {
		const b = basis();
		const draussen = mkdtempSync(join(tmpdir(), 'rs-draussen-'));
		writeFileSync(join(draussen, 'geheim.txt'), 'x');
		try {
			symlinkSync(draussen, join(b, 'dateien', 'link'), 'junction');
		} catch {
			return; // ohne Rechte für Verknüpfungen nicht prüfbar
		}
		expect(() => pfadInAblage(b, 'dateien/link/geheim.txt')).toThrow(/Ungültiger Dateipfad/);
	});
});

describe('Pfade aus Windows-Beständen', () => {
	it('gespeichert wird immer mit „/“, gelesen auch mit „\\“', async () => {
		const { db, basis, firmaId } = await aufbau();
		const id = beleg(db, basis, firmaId, 'pfadprobe').id;
		const { pfad } = db.select().from(dateien).where(eq(dateien.id, id)).get()!;
		expect(pfad).toMatch(/^dateien\/beleg\/\d{4}\/[0-9a-f-]{36}\.pdf$/);

		// So stand es bis 0.1.0-alpha.3 in der Datenbank
		db.update(dateien)
			.set({ pfad: pfad.replaceAll('/', '\\') })
			.where(eq(dateien.id, id))
			.run();
		expect(leseDatei(db, basis, id).unveraendert).toBe(true);
		expect(ablagePfad('dateien\\beleg\\2026\\a.pdf')).toBe('dateien/beleg/2026/a.pdf');
	});

	it('„\\“ hilft nicht beim Ausbruch aus der Ablage', () => {
		const b = basis();
		for (const p of ['dateien\\..\\geheim.pdf', '..\\dateien\\x', 'dateien\\..\\..\\x'])
			expect(() => pfadInAblage(b, p), p).toThrow(/Ungültiger Dateipfad/);
	});

	it('Migration 0024 stellt alte Pfade um und schließt 0-€-Rechnungen', async () => {
		const { db, basis, firmaId } = await aufbau();
		const id = beleg(db, basis, firmaId, 'altbestand').id;
		const { pfad } = db.select().from(dateien).where(eq(dateien.id, id)).get()!;
		const andere = db.select().from(dateien).all().length;
		db.update(dateien)
			.set({ pfad: pfad.replaceAll('/', '\\') })
			.where(eq(dateien.id, id))
			.run();
		const vorlage = db
			.select()
			.from(rechnungen)
			.all()
			.find((r) => r.typ === 'rechnung' && r.nummer)!;
		const { id: _id, ...felder } = vorlage;
		void _id;
		const lege = (nummer: string | null, summeBruttoCent: number, status: 'offen' | 'entwurf') =>
			db
				.insert(rechnungen)
				.values({ ...felder, nummer, summeBruttoCent, status, pdfDateiId: null, xmlDateiId: null })
				.returning()
				.get().id;
		const null0 = lege('NULL-1', 0, 'offen');
		const offen = lege('NULL-2', 100, 'offen');
		const entwurf = lege(null, 0, 'entwurf');

		const sql = readFileSync('drizzle/0024_pfade_und_nullrechnungen.sql', 'utf8');
		for (const s of sql.split('--> statement-breakpoint')) db.$client.exec(s);

		expect(db.select().from(dateien).where(eq(dateien.id, id)).get()!.pfad).toBe(pfad);
		expect(db.select().from(dateien).all()).toHaveLength(andere);
		const status = (x: number) =>
			db.select().from(rechnungen).where(eq(rechnungen.id, x)).get()!.status;
		expect([status(null0), status(offen), status(entwurf)]).toEqual([
			'bezahlt',
			'offen',
			'entwurf'
		]);
	});
});
