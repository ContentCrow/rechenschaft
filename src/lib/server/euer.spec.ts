import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { importiereKunden, leseExcel } from './import';
import { analysiere, importiere } from './importRechnungen';
import { analysiereEuerImport, importiereEuer } from './importEuer';
import { euerBericht, euerMonatsWerte, setzeBerichtsWaehrung, setzeKurs } from './euer';
import { speichereAusgabe } from './ausgaben';
import { speichereAnlage } from './anlagen';
import { speichereFinanzierung } from './finanzierungen';
import { belegeZu } from './belege';
import { ausgaben, dateien, finanzierungen, zahlungen } from './db/schema';
import { parseInvoizKunden } from '#lib/domain/import/invoizKunden.js';
import { validiereAusgabe } from '#lib/domain/ausgabe.js';
import { validiereAnlage } from '#lib/domain/afa.js';

const PDF = Buffer.from('%PDF-1.4\n%%EOF');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

async function neueDb() {
	const db = oeffneDatenbank(':memory:');
	await richteEin(db, {
		firmenname: 'X',
		inhaberVorname: '',
		inhaberNachname: '',
		email: 'x@example.org',
		passwort: 'x'.repeat(12),
		naechsteRechnungsnummer: 1,
		naechsteKundennummer: 10000,
		kleinunternehmerSeit: '2023-01-01'
	});
	return db;
}

describe('Ausgaben, Anlagen, Finanzierungen → EÜR', () => {
	it('rechnet ein Jahr durch und rechnet in CHF um', async () => {
		const db = await neueDb();
		const basis = mkdtempSync(join(tmpdir(), 'rs-'));
		const a = validiereAusgabe({
			nummer: '001',
			empfaenger: 'Hoster',
			belegdatum: '20.09.2025',
			bezahlt: 'on',
			zahlungsdatum: '2025-09-21',
			brutto: '36,27',
			steuersatz: '19'
		});
		expect(a.ok).toBe(true);
		const gespeichert = speichereAusgabe(
			db,
			basis,
			1,
			null,
			a.werte,
			[{ name: 'r.pdf', inhalt: PDF }],
			null
		);
		expect(gespeichert.nummer).toBe('001');
		expect(belegeZu(db, 1, 'ausgabe', gespeichert.id)).toHaveLength(1);
		// Vorschlag wurde verbraucht → nächste Nummer 002
		const b = validiereAusgabe({
			nummer: '002',
			empfaenger: 'Post',
			belegdatum: '2025-12-28',
			brutto: '28,50',
			steuersatz: '0'
		});
		speichereAusgabe(db, basis, 1, null, b.werte, [], null);

		const laptop = validiereAnlage({
			bezeichnung: 'Laptop',
			anschaffungsdatum: '2025-10-15',
			brutto: '1.190,00',
			steuersatz: '19',
			methode: 'linear',
			nutzungsdauer: '3'
		});
		expect(laptop.ok).toBe(true);
		const anlage = speichereAnlage(db, basis, 1, null, laptop.werte, [], null);
		// Kleinunternehmer: Anschaffungskosten = brutto
		expect(anlage.anschaffungskostenCent).toBe(119000);

		speichereFinanzierung(
			db,
			basis,
			1,
			null,
			{ datum: '2025-02-03', art: 'entnahme', betragCent: 200000, beschreibung: '' },
			[{ name: 'k.png', inhalt: PNG }],
			null
		);
		speichereFinanzierung(
			db,
			basis,
			1,
			null,
			{ datum: '2024-02-03', art: 'einlage', betragCent: 1000, beschreibung: '' },
			[],
			null
		);

		setzeBerichtsWaehrung(db, 1, 'chf');
		setzeKurs(db, 1, 'CHF', 2025, 95238254, 'ESTV');
		const r = euerBericht(db, 1, 2025);
		expect(r.ergebnis).toMatchObject({
			summeEinnahmen: 0,
			ausgabenNetto: 3048,
			enthalteneVorsteuer: 579,
			abschreibungen: 9917,
			investitionen: 119000,
			finanzierung: -200000
		});
		expect(r.ergebnis.gewinn).toBe(-(3627 + 9917));
		expect(r.warnungen.join(' ')).toMatch(
			/1 Ausgaben mit Belegdatum 2025 haben noch kein Zahlungsdatum/
		);
		expect(r.waehrung).toBe('CHF');
		expect(r.fremd!.gewinn).toBe(Math.round(-(3627 + 9917) * 0.95238254));
		expect(r.anlagenverzeichnis[0]).toMatchObject({ afaCent: 9917, restwertEndeCent: 109083 });
		expect(r.kleinunternehmer).toBe(true);

		// Monatswerte ergeben in Summe exakt die EÜR; AfA ab Oktober verteilt
		const monate = euerMonatsWerte(db, 1, 2025);
		expect(monate.reduce((s, m) => s + m.ausgaben, 0)).toBe(r.ergebnis.summeAusgaben);
		expect(monate.reduce((s, m) => s + m.gewinn, 0)).toBe(r.ergebnis.gewinn);
		expect(monate[8].ausgaben).toBe(3627); // September: Hoster
		expect(monate[9].ausgaben + monate[10].ausgaben + monate[11].ausgaben).toBe(9917);
		expect(monate[0].ausgaben).toBe(0);
		// Folgejahr: Laptop läuft das ganze Jahr
		const r26 = euerBericht(db, 1, 2026);
		const m26 = euerMonatsWerte(db, 1, 2026);
		expect(m26.reduce((s, m) => s + m.ausgaben, 0)).toBe(r26.ergebnis.summeAusgaben);
		expect(m26.every((m) => m.ausgaben > 0)).toBe(true);
	});
});

const echt = [
	'.local/EUR_ergaenzt.xlsx',
	'.local/Rechnungsliste.xlsx',
	'.local/Kundenliste.xlsx'
].every(existsSync);

describe.skipIf(!echt)('Import der echten EÜR-Tabelle (nur lokal)', () => {
	it('importiert Ausgaben, Belege, Finanzierungen und Zahlungsdaten genau einmal', async () => {
		const db = await neueDb();
		importiereKunden(
			db,
			1,
			parseInvoizKunden(await leseExcel(readFileSync('.local/Kundenliste.xlsx'))).zeilen.map(
				(z) => z.werte
			)
		);
		const basis = mkdtempSync(join(tmpdir(), 'rs-'));
		const rOrdner = join(basis, 'import-tmp', '00000000-0000-0000-0000-000000000001');
		mkdirSync(rOrdner, { recursive: true });
		copyFileSync('.local/Rechnungsliste.xlsx', join(rOrdner, 'R.xlsx'));
		await analysiere(db, 1, rOrdner);
		await importiere(db, 1, basis, rOrdner, null);

		const ordner = join(basis, 'import-tmp', '00000000-0000-0000-0000-000000000002');
		const vorbereiten = () => {
			mkdirSync(ordner, { recursive: true });
			copyFileSync('.local/EUR_ergaenzt.xlsx', join(ordner, 'EUR.xlsx'));
			writeFileSync(join(ordner, '001_Netcup.pdf'), PDF);
			writeFileSync(join(ordner, 'Beleg 012 iStock.png'), PNG);
			writeFileSync(join(ordner, '000_unbekannt.pdf'), PDF);
		};
		vorbereiten();
		const a = await analysiereEuerImport(db, 1, ordner);
		expect(a.blaetter).toEqual({
			ausgaben: 'Ausgaben',
			finanzierung: 'Finanzierung',
			einnahmen: 'Einnahmen'
		});
		expect(a.ausgaben.length).toBeGreaterThanOrEqual(20);
		expect(a.ausgaben.filter((e) => e.aktion === 'fehler')).toEqual([]);
		expect(a.ausgaben.find((e) => e.nummer === '001')).toMatchObject({
			belege: ['001_Netcup.pdf']
		});
		expect(a.ausgaben.find((e) => e.nummer === '001')!.zeile.empfaenger).toBe('Netcup');
		expect(a.ungenutzt.map((u) => u.datei)).toEqual(['000_unbekannt.pdf']);
		expect(a.finanzierungen.filter((e) => e.aktion === 'neu').length).toBeGreaterThanOrEqual(12);
		const setzen = a.einnahmen.filter((e) => e.aktion === 'aktualisieren').length;
		expect(setzen).toBeGreaterThan(60);

		const r = await importiereEuer(db, 1, basis, ordner, null);
		expect(r.ausgaben).toBe(a.ausgaben.length);
		expect(r.belege).toBe(2);
		expect(r.zahlungsdaten).toBe(setzen);
		expect(
			db
				.select()
				.from(dateien)
				.all()
				.filter((d) => d.besitzerTyp === 'ausgabe')
		).toHaveLength(2);

		// Zweiter Lauf: nichts doppelt
		vorbereiten();
		const b = await analysiereEuerImport(db, 1, ordner);
		expect(b.ausgaben.every((e) => e.aktion === 'vorhanden')).toBe(true);
		expect(b.finanzierungen.every((e) => e.aktion === 'vorhanden')).toBe(true);
		expect(b.einnahmen.filter((e) => e.aktion === 'aktualisieren')).toHaveLength(0);

		const anzahl = db.select().from(ausgaben).all().length;
		expect(anzahl).toBe(a.ausgaben.length);
		expect(db.select().from(finanzierungen).all().length).toBe(r.finanzierungen);
		const bericht = euerBericht(db, 1, 2025);
		// Kontrollsumme gegen die Tabelle: bezahlte Ausgaben 2025
		const soll = a.ausgaben
			.filter((e) => e.zeile.zahlungsdatum?.startsWith('2025'))
			.reduce((s, e) => s + e.zeile.bruttoCent, 0);
		expect(bericht.ergebnis.ausgabenNetto + bericht.ergebnis.enthalteneVorsteuer).toBe(soll);
		const einnahmen2025 = db
			.select()
			.from(zahlungen)
			.all()
			.filter((z) => z.datum.startsWith('2025'));
		expect(bericht.ergebnis.summeEinnahmen).toBe(
			einnahmen2025.reduce((s, z) => s + z.betragCent, 0)
		);
		console.log('EÜR 2025 (echte Daten):', bericht.ergebnis, bericht.warnungen);
	});
});
