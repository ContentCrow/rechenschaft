import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { speichereAusgabe } from './ausgaben';
import { speichereFinanzierung } from './finanzierungen';
import { belegExport, sichererName } from './belegExport';
import { crc32, erzeugeZip } from './zip';
import { validiereAusgabe } from '#lib/domain/ausgabe.js';

/** Zentralverzeichnis eines ZIPs lesen (nur für den Test). */
function zipNamen(zip: Buffer) {
	const ende = zip.length - 22;
	expect(zip.readUInt32LE(ende)).toBe(0x06054b50);
	const anzahl = zip.readUInt16LE(ende + 10);
	let p = zip.readUInt32LE(ende + 16);
	const namen: string[] = [];
	for (let i = 0; i < anzahl; i++) {
		expect(zip.readUInt32LE(p)).toBe(0x02014b50);
		const laenge = zip.readUInt16LE(p + 28);
		namen.push(zip.subarray(p + 46, p + 46 + laenge).toString('utf8'));
		p += 46 + laenge;
	}
	return namen;
}

describe('zip', () => {
	it('CRC-32 Prüfwert', () => {
		expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926);
	});
	it('schreibt Einträge mit UTF-8-Namen', () => {
		const z = erzeugeZip([
			{ name: 'a/Über.txt', inhalt: Buffer.from('x') },
			{ name: 'b.txt', inhalt: Buffer.alloc(0) }
		]);
		expect(zipNamen(z)).toEqual(['a/Über.txt', 'b.txt']);
	});
	it('macht Dateinamen sicher', () => {
		expect(sichererName('001_A/B: "C"?')).toBe('001_A_B_ _C_');
		expect(sichererName('...')).toBe('Beleg');
	});
});

describe('belegExport', () => {
	it('ordnet nach Jahr, benennt lesbar und listet fehlende Belege', async () => {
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
		const basis = mkdtempSync(join(tmpdir(), 'rs-exp-'));
		const PDF = Buffer.from('%PDF-1.4\n%%EOF');
		const ausgabe = (nummer: string, beleg: string, zahlung: string | null) =>
			validiereAusgabe({
				nummer,
				empfaenger: 'Netcup',
				beschreibung: 'Webhosting',
				belegdatum: beleg,
				...(zahlung ? { bezahlt: 'on', zahlungsdatum: zahlung } : {}),
				brutto: '36,27',
				steuersatz: '19'
			}).werte;
		speichereAusgabe(
			db,
			basis,
			1,
			null,
			ausgabe('001', '2024-12-28', '2025-01-03'),
			[{ name: 'r.pdf', inhalt: PDF }],
			null
		);
		speichereAusgabe(db, basis, 1, null, ausgabe('002', '2025-03-01', null), [], null);
		speichereAusgabe(db, basis, 1, null, ausgabe('003', '2024-05-01', '2024-05-02'), [], null);
		speichereFinanzierung(
			db,
			basis,
			1,
			null,
			{ datum: '2025-02-03', art: 'entnahme', betragCent: 100, beschreibung: '' },
			[],
			null
		);

		const r = belegExport(db, basis, 1, 2025);
		expect(r.dateien).toBe(1);
		expect(r.fehlend).toBe(2); // Ausgabe 002 und die Entnahme
		expect(zipNamen(r.zip)).toEqual([
			'Belege_2025/EUER_2025.xlsx',
			'Belege_2025/EUER_2025.csv',
			'Belege_2025/Verzeichnis.csv',
			'Belege_2025/Ausgaben/001_Netcup_Webhosting.pdf'
		]);
	});
});
