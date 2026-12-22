import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { setzeDatenschluesselFuerTests } from './dateiKrypto';
import { dateien, fehlerprotokoll, kunden } from './db/schema';
import { exportDownload, raeumeExportResteAuf } from './exportStand';
import { aufbau, beleg } from './sicherung.testhilfe';
import { leseExport } from './vollexport';

const g = globalThis as { __rechenschaftDbSchluessel?: string };
afterEach(() => {
	delete g.__rechenschaftDbSchluessel;
	setzeDatenschluesselFuerTests(null);
});

async function verschluesselt() {
	const schluessel = randomBytes(32).toString('hex');
	g.__rechenschaftDbSchluessel = schluessel;
	setzeDatenschluesselFuerTests(schluessel);
	return aufbau(schluessel);
}
const staende = (basis: string) => readdirSync(basis).filter((d) => d.startsWith('export-stand-'));

it('Änderungen während des Downloads verändern den Export nicht', async () => {
	const { db, basis, firmaId } = await verschluesselt();
	const belegId = beleg(db, basis, firmaId, 'waehrenddessen').id;
	const kundenVorher = db.select().from(kunden).where(eq(kunden.firmaId, firmaId)).all().length;
	const leser = exportDownload(db, basis, firmaId).getReader();
	const teile: Uint8Array[] = [(await leser.read()).value!];
	expect(staende(basis)).toHaveLength(1);

	// Mitten im Download: Beleg samt Datei löschen, Kunden anlegen
	const { pfad } = db.select().from(dateien).where(eq(dateien.id, belegId)).get()!;
	rmSync(join(basis, pfad));
	db.delete(dateien).where(eq(dateien.id, belegId)).run();
	db.insert(kunden).values({ firmaId, nummer: '99999', typ: 'firma', firmenname: 'Neu' }).run();

	for (let t = await leser.read(); !t.done; t = await leser.read()) teile.push(t.value);
	const zip = join(basis, 'export.zip');
	writeFileSync(zip, Buffer.concat(teile));
	const { manifest, tabellen } = leseExport(zip);
	expect(manifest.warnungen).toEqual([]);
	expect(manifest.tabellen!.kunden).toBe(kundenVorher);
	expect(JSON.stringify([...tabellen.values()])).toContain('waehrenddessen.pdf');
	expect(staende(basis)).toEqual([]);
});

it('Abbruch und Neustart räumen den Schnappschuss weg', async () => {
	const { db, basis, firmaId } = await verschluesselt();
	const leser = exportDownload(db, basis, firmaId).getReader();
	await leser.read();
	expect(staende(basis)).toHaveLength(1);
	await leser.cancel();
	expect(staende(basis)).toEqual([]);

	mkdirSync(join(basis, 'export-stand-rest'));
	raeumeExportResteAuf(basis);
	expect(staende(basis)).toEqual([]);
	expect(existsSync(join(basis, 'dateien'))).toBe(true);
});

it('ohne Schnappschuss kommt der Export trotzdem heraus, mit Eintrag im Protokoll', async () => {
	const { db, basis, firmaId } = await verschluesselt();
	delete g.__rechenschaftDbSchluessel; // die Kopie lässt sich nicht öffnen
	const leser = exportDownload(db, basis, firmaId).getReader();
	let bytes = 0;
	for (let t = await leser.read(); !t.done; t = await leser.read()) bytes += t.value.length;
	expect(bytes).toBeGreaterThan(1000);
	expect(db.select().from(fehlerprotokoll).all()[0].meldung).toMatch(/ohne Schnappschuss/);
	expect(staende(basis)).toEqual([]);
});
