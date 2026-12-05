import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { leseDatei, speichereDatei } from './dateien';
import {
	ausAblage,
	istVerschluesselt,
	setzeDatenschluesselFuerTests,
	verschluesseleBestand,
	zurAblage
} from './dateiKrypto';

const SCHLUESSEL = 'ab'.repeat(32);
const ANDERER = 'cd'.repeat(32);
const BELEG = Buffer.from('%PDF-1.7 Quittung Beispiel GmbH, Erika Muster, 42,00 EUR');

afterEach(() => setzeDatenschluesselFuerTests(null));

describe('Dateien verschlüsselt ablegen', () => {
	it('ohne Schlüssel bleibt alles Klartext (Serverbetrieb)', () => {
		setzeDatenschluesselFuerTests(null);
		expect(zurAblage(BELEG)).toEqual(BELEG);
		expect(ausAblage(BELEG)).toEqual(BELEG);
	});

	it('mit Schlüssel: kein Klartext auf der Platte, Lesen liefert das Original', async () => {
		const db = oeffneDatenbank(':memory:');
		await richteEin(db, {
			firmenname: 'Beispiel GmbH',
			inhaberVorname: 'Erika',
			inhaberNachname: 'Muster',
			email: 'erika@example.org',
			passwort: 'x'.repeat(12),
			naechsteRechnungsnummer: 1,
			naechsteKundennummer: 10000,
			kleinunternehmerSeit: '2023-01-01'
		});
		const basis = mkdtempSync(join(tmpdir(), 'rs-krypto-'));
		setzeDatenschluesselFuerTests(SCHLUESSEL);
		const d = speichereDatei(db, basis, {
			firmaId: 1,
			besitzerTyp: 'ausgabe',
			besitzerId: 1,
			art: 'beleg',
			inhalt: BELEG,
			name: 'quittung.pdf',
			mime: 'application/pdf'
		});
		const roh = readFileSync(join(basis, d.pfad));
		expect(istVerschluesselt(roh)).toBe(true);
		expect(roh.includes('Erika')).toBe(false);
		expect(roh.includes('%PDF')).toBe(false);
		const gelesen = leseDatei(db, basis, d.id);
		expect(gelesen.inhalt).toEqual(BELEG);
		expect(gelesen.unveraendert).toBe(true);
		expect(d.groesse).toBe(BELEG.length);
	});

	it('erkennt Manipulation und falschen Schlüssel, verlangt einen Schlüssel', () => {
		setzeDatenschluesselFuerTests(SCHLUESSEL);
		const verschluesselt = zurAblage(BELEG);
		const kaputt = Buffer.from(verschluesselt);
		kaputt[kaputt.length - 1] ^= 1;
		expect(() => ausAblage(kaputt)).toThrow(/nicht entschlüsseln/);
		setzeDatenschluesselFuerTests(ANDERER);
		expect(() => ausAblage(verschluesselt)).toThrow(/nicht entschlüsseln/);
		setzeDatenschluesselFuerTests(null);
		expect(() => ausAblage(verschluesselt)).toThrow(/kein Schlüssel/);
	});

	it('jede Ablage bekommt einen eigenen IV', () => {
		setzeDatenschluesselFuerTests(SCHLUESSEL);
		expect(zurAblage(BELEG).equals(zurAblage(BELEG))).toBe(false);
	});

	it('stellt den Bestand beim Start um, auch den Papierkorb, und räumt Reste ab', () => {
		const basis = mkdtempSync(join(tmpdir(), 'rs-bestand-'));
		const a = join(basis, 'dateien', 'beleg', '2026', 'a-quittung.pdf');
		const b = join(basis, 'papierkorb', '2026-11-01', 'dateien', 'beleg', '2026', 'b.pdf');
		const rest = a + '.rs-verschluesselt-neu';
		for (const p of [a, b]) {
			mkdirSync(join(p, '..'), { recursive: true });
			writeFileSync(p, BELEG);
		}
		writeFileSync(rest, 'halb');
		expect(verschluesseleBestand(basis, null)).toBe(0); // ohne Schlüssel: nichts
		setzeDatenschluesselFuerTests(SCHLUESSEL);
		expect(verschluesseleBestand(basis)).toBe(2);
		expect(existsSync(rest)).toBe(false);
		for (const p of [a, b]) {
			expect(istVerschluesselt(readFileSync(p))).toBe(true);
			expect(ausAblage(readFileSync(p))).toEqual(BELEG);
		}
		expect(verschluesseleBestand(basis)).toBe(0); // schon verschlüsselt
	});
});
