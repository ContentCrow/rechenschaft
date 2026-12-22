import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { inhaltsDisposition, istGenerischerName } from './dateiname';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { speichereAusgabe } from './ausgaben';
import { belegeZu } from './belege';
import { validiereAusgabe } from '#lib/domain/ausgabe.js';

describe('istGenerischerName', () => {
	it.each([
		['image.jpg', true],
		['IMG_20261101_143200.jpg', true],
		['PXL_20261101_143200123.jpg', true],
		['foto-1730471234567.jpg', true],
		['scan0001.pdf', true],
		['WhatsApp Image 2026-11-01 at 14.32.00.jpeg', false],
		['3f2a9c1e-8b7d-4c2a-9e1f-0a1b2c3d4e5f.png', true],
		['Rechnung Netcup.pdf', false],
		['001_Netcup.pdf', false],
		['Beleg 014 Zoom.pdf', false]
	])('%s → %s', (name, erwartet) => expect(istGenerischerName(name)).toBe(erwartet));
});

it('benennt Kamerafotos nach Beleg-Nr., Empfänger und Datum', async () => {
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
	const basis = mkdtempSync(join(tmpdir(), 'rs-foto-'));
	const jpg = (n: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, n]);
	const a = speichereAusgabe(
		db,
		basis,
		1,
		null,
		validiereAusgabe({
			nummer: '007',
			empfaenger: 'Bäckerei Süß',
			belegdatum: '2026-11-01',
			brutto: '4,20',
			steuersatz: '7'
		}).werte,
		[
			{ name: 'foto-1730471234567.jpg', inhalt: jpg(1) },
			{ name: 'foto-1730471239999.jpg', inhalt: jpg(2) },
			{ name: 'Quittung Bäcker.pdf', inhalt: Buffer.from('%PDF-1.4\n%%EOF') }
		],
		null
	);
	expect(belegeZu(db, 1, 'ausgabe', a.id).map((b) => b.originalName)).toEqual([
		'007_Bäckerei Süß_2026-11-01.jpg',
		'007_Bäckerei Süß_2026-11-01_2.jpg',
		'Quittung Bäcker.pdf'
	]);
});

describe('inhaltsDisposition', () => {
	it('ist für jeden Namen ein gültiger Header und trägt den vollen Namen kodiert', () => {
		for (const name of [
			'Rechnung 2026–001.pdf',
			'Müller & Söhne (€).pdf',
			'日本.pdf',
			'halb\ud800.pdf',
			'a"b\r\nSet-Cookie: x=1.pdf'
		]) {
			const wert = inhaltsDisposition(name);
			expect(new Headers({ 'content-disposition': wert }).get('content-disposition')).toBe(wert);
			expect(wert).toMatch(
				/^attachment; filename="[\x20-\x21\x23-\x7e]*"; filename\*=UTF-8''[^\s"]+$/
			);
		}
		expect(decodeURIComponent(inhaltsDisposition('2026–001.pdf').split("''")[1])).toBe(
			'2026–001.pdf'
		);
		expect(inhaltsDisposition('a.pdf', true)).toBe(
			`inline; filename="a.pdf"; filename*=UTF-8''a.pdf`
		);
	});
});
