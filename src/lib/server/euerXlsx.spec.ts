import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import readXlsxFile from 'read-excel-file/node';
import { expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { speichereAusgabe } from './ausgaben';
import { speichereAnlage } from './anlagen';
import { speichereFinanzierung } from './finanzierungen';
import { euerBericht, setzeBerichtsWaehrung, setzeKurs } from './euer';
import { euerXlsx } from './euerXlsx';
import { validiereAusgabe } from '#lib/domain/ausgabe.js';
import { validiereAnlage } from '#lib/domain/afa.js';

it('schreibt die EÜR als Excel mit Blättern, Formeln und zwischengespeicherten Werten', async () => {
	const db = oeffneDatenbank(':memory:');
	await richteEin(db, {
		firmenname: 'Testfirma',
		inhaberVorname: '',
		inhaberNachname: '',
		email: 'x@example.org',
		passwort: 'x'.repeat(12),
		naechsteRechnungsnummer: 1,
		naechsteKundennummer: 10000,
		kleinunternehmerSeit: '2023-01-01'
	});
	const basis = mkdtempSync(join(tmpdir(), 'rs-xl-'));
	speichereAusgabe(
		db,
		basis,
		1,
		null,
		validiereAusgabe({
			nummer: '001',
			empfaenger: 'Netcup',
			beschreibung: 'Webhosting <12 Monate> & mehr',
			belegdatum: '2025-09-20',
			bezahlt: 'on',
			zahlungsdatum: '2025-09-21',
			brutto: '36,27',
			steuersatz: '19'
		}).werte,
		[],
		null
	);
	speichereAnlage(
		db,
		basis,
		1,
		null,
		validiereAnlage({
			bezeichnung: 'Notebook',
			anschaffungsdatum: '2025-10-15',
			brutto: '1.190,00',
			steuersatz: '19',
			methode: 'linear',
			nutzungsdauer: '3'
		}).werte,
		[],
		null
	);
	speichereFinanzierung(
		db,
		basis,
		1,
		null,
		{ datum: '2025-02-03', art: 'entnahme', betragCent: 200000, beschreibung: '' },
		[],
		null
	);
	setzeBerichtsWaehrung(db, 1, 'CHF');
	setzeKurs(db, 1, 'CHF', 2025, 95238254, 'ESTV');

	const datei = euerXlsx(db, 1, 2025);
	const blaetter = (await readXlsxFile(datei)) as unknown as {
		sheet: string;
		data: unknown[][];
	}[];
	expect(blaetter.map((b) => b.sheet)).toEqual([
		'Einnahmen',
		'Ausgaben',
		'Investition',
		'Finanzierung',
		'Dashboard Einnahme-Ausgaben'
	]);
	const ausgaben = blaetter[1].data;
	expect(ausgaben[2].slice(0, 4)).toEqual([
		'Beleg Nr.',
		'Rechnungsdatum',
		'Zahlungsdatum',
		'Beleg - Geschäftsvorgang'
	]);
	expect(ausgaben[3][0]).toBe(1);
	expect(ausgaben[3][3]).toBe('Webhosting <12 Monate> & mehr (Netcup)');
	expect(ausgaben[3][4]).toBe(36.27);
	expect(ausgaben[3][6]).toBe(30.48);

	const d = blaetter[4].data;
	const zeile = (text: string) => d.find((r) => r[2] === text)!;
	const e = euerBericht(db, 1, 2025).ergebnis;
	expect(zeile('Ausgaben netto')[3]).toBe(e.ausgabenNetto / 100);
	expect(zeile('Abschreibungen')[3]).toBe(99.17);
	expect(zeile('= Gewinn / Verlust')[3]).toBe(e.gewinn / 100);
	expect(zeile('Summe Investition')[3]).toBe(-1190);
	expect(zeile('Summe Finanzierung - Entnahme')[3]).toBe(-2000);
	expect(zeile('Überschuss / Defizit')[3]).toBe(e.ueberschuss / 100);
	// Gewinn-Rechnung mit Fremdwährungsspalte daneben
	expect(d[1].slice(2, 5)).toEqual(['GEWINN - RECHNUNG', 'EUR', 'CHF']);
	expect(zeile('= Gewinn / Verlust')[4]).toBeCloseTo((e.gewinn / 100) * 0.95238254, 2);
	expect(zeile('Ausgaben netto')[4]).toBeCloseTo((e.ausgabenNetto / 100) * 0.95238254, 2);
	expect(d[12][7]).toBe(0.95238254);
});
