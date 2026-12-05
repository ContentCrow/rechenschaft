import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { firmen, kunden, nutzer, zahlungen } from './db/schema';
import { erstelleEntwurf, schliesseAb, speichereEntwurf } from './rechnungen';
import { analysiereEuerImport, importiereEuer, ZAHLUNG_TABELLE_NOTIZ } from './importEuer';
import { ZAHLUNG_IMPORT_NOTIZ } from './importRechnungen';
import { erzeugeXlsx } from './xlsx';
import { parsePositionen } from '#lib/domain/rechnung.js';

it('bestätigt ein vorläufiges Zahlungsdatum auch dann, wenn es mit der Tabelle übereinstimmt', async () => {
	const db = oeffneDatenbank(':memory:');
	await richteEin(db, {
		firmenname: 'X',
		inhaberVorname: '',
		inhaberNachname: '',
		email: 'x@example.org',
		passwort: 'x'.repeat(12),
		naechsteRechnungsnummer: 66,
		naechsteKundennummer: 10000,
		kleinunternehmerSeit: '2023-01-01'
	});
	const nutzerId = db.select().from(nutzer).get()!.id;
	db.update(firmen).set({ strasse: 'Weg 1', plz: '44793', ort: 'Bochum' }).run();
	const kundeId = db
		.insert(kunden)
		.values({
			firmaId: 1,
			nummer: '10001',
			typ: 'privat',
			vorname: 'Teresa',
			nachname: 'S',
			strasse: 'A 1',
			plz: '1',
			ort: 'B'
		})
		.returning()
		.get().id;
	const e = erstelleEntwurf(db, 1, nutzerId);
	const { positionen } = parsePositionen(
		[
			{
				artikelId: null,
				artikelnummer: '',
				bezeichnung: 'X',
				beschreibung: '',
				menge: '1',
				einheitName: '',
				einheitCode: 'H87',
				preis: '106,40',
				rabatt: ''
			}
		],
		true
	);
	speichereEntwurf(db, 1, e.id, {
		kundeId,
		rechnungsdatum: '2025-11-28',
		leistungVon: null,
		leistungBis: null,
		zahlungsbedingungId: 1,
		titel: 'Rechnung',
		einleitung: '',
		schlusstext: '',
		positionen
	});
	expect(schliesseAb(db, 1, e.id, nutzerId)).toMatchObject({ ok: true, nummer: '0066' });
	db.insert(zahlungen)
		.values({
			rechnungId: e.id,
			datum: '2025-11-28',
			betragCent: 10640,
			notiz: ZAHLUNG_IMPORT_NOTIZ
		})
		.run();

	const basis = mkdtempSync(join(tmpdir(), 'rs-eur-'));
	const ordner = join(basis, 'import-tmp', '00000000-0000-0000-0000-000000000009');
	mkdirSync(ordner, { recursive: true });
	writeFileSync(
		join(ordner, 'EUR.xlsx'),
		erzeugeXlsx([
			{
				name: 'Einnahmen',
				zeilen: [
					['Erfassung der Einnahmen'],
					[
						'Beleg Nr.',
						'Rechnungsdatum',
						'Zahlungsdatum',
						'Rechnungs-Nr.',
						'Beleg - Geschäftsvorgang',
						'Betrag brutto'
					],
					[66, '28.11.2025', '28.11.2025', 'R-0066', 'Dienstleistung', 106.4]
				]
			}
		])
	);
	const a = await analysiereEuerImport(db, 1, ordner);
	expect(a.einnahmen[0]).toMatchObject({ aktion: 'aktualisieren' });
	expect(a.einnahmen[0].grund).toMatch(/bestätigt/);
	const r = await importiereEuer(db, 1, basis, ordner, nutzerId);
	expect(r.zahlungsdaten).toBe(1);
	expect(db.select().from(zahlungen).where(eq(zahlungen.rechnungId, e.id)).get()).toMatchObject({
		datum: '2025-11-28',
		notiz: ZAHLUNG_TABELLE_NOTIZ
	});
});
