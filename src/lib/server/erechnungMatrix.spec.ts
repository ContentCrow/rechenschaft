// Fallmatrix für die E-Rechnungs-Prüfung (desktop/werkzeug/erechnung.mjs): legt eine Datenbank mit
// abgeschlossenen E-Rechnungen an, alle mit erfundenen Daten. XML und PDF holt danach das Prüfskript
// über die normalen Endpunkte des gebauten Servers, damit genau das geprüft wird, was die App ausgibt.
//
// ERECHNUNG_MATRIX=/ordner npx vitest --run erechnungMatrix
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { oeffneDatenbank } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { firmen, kunden, nutzer } from './db/schema';
import {
	erstelleEntwurf,
	holeRechnung,
	schliesseAb,
	speichereEntwurf,
	storniere
} from './rechnungen';
import { sichereXRechnung } from './xrechnung';
import { parsePositionen } from '#lib/domain/rechnung.js';

const ORDNER = process.env.ERECHNUNG_MATRIX;

type Position = {
	bezeichnung: string;
	menge: string;
	einheitName: string;
	einheitCode: string;
	preis: string;
	rabatt?: string;
	satz?: number; // Steuersatz in Hundertstel-Prozent, ohne Angabe der Standardsatz
};

describe.skipIf(!ORDNER)('Fallmatrix E-Rechnung schreiben (nur für erechnung.mjs)', () => {
	it('B2B, B2G, B2C, Kleinunternehmer, Regelbesteuerung, Storno', async () => {
		rmSync(ORDNER!, { recursive: true, force: true });
		mkdirSync(ORDNER!, { recursive: true });
		const db = oeffneDatenbank(join(ORDNER!, 'rechenschaft.db'));
		await richteEin(db, {
			firmenname: 'Muster Design',
			inhaberVorname: 'Erika',
			inhaberNachname: 'Muster',
			email: 'erika@example.org',
			passwort: 'x'.repeat(12),
			naechsteRechnungsnummer: 1,
			naechsteKundennummer: 10000,
			kleinunternehmerSeit: '2025-01-01'
		});
		const nutzerId = db.select().from(nutzer).get()!.id;
		// Bis Ende 2025 Kleinunternehmer, ab 2026 regelbesteuert (Soll)
		db.$client.prepare("UPDATE steuerstatus SET gueltig_bis = '2025-12-31'").run();
		db.$client
			.prepare(
				"INSERT INTO steuerstatus (firma_id, art, versteuerung, gueltig_ab) VALUES (1, 'regelbesteuert', 'soll', '2026-01-01')"
			)
			.run();
		db.update(firmen)
			.set({
				strasse: 'Weg 1',
				plz: '44793',
				ort: 'Bochum',
				telefon: '0234 123',
				steuernummer: '350/123/45678',
				iban: 'DE89 3704 0044 0532 0130 00',
				deaktivierteModule: null
			})
			.run();

		const kunde = (werte: Partial<typeof kunden.$inferInsert> & { nummer: string }) =>
			db
				.insert(kunden)
				.values({
					firmaId: 1,
					typ: 'firma',
					strasse: 'Allee 25',
					plz: '44789',
					ort: 'Bochum',
					email: 'buchhaltung@example.org',
					...werte
				})
				.returning()
				.get().id;
		const firma = kunde({ nummer: '10001', firmenname: 'Beispiel GmbH', ustIdnr: 'DE999999999' });
		const privat = kunde({
			nummer: '10002',
			typ: 'privat',
			vorname: 'Max',
			nachname: 'Mustermann',
			email: 'max@example.org'
		});
		const behoerde = kunde({
			nummer: '10003',
			firmenname: 'Stadt Beispielstadt, Amt für Digitales',
			leitwegId: '04011000-1234512345-06'
		});

		const faelle: { name: string; beschreibung: string; id: number; nummer: string }[] = [];
		function rechnung(
			name: string,
			beschreibung: string,
			kundeId: number,
			datum: string,
			leistung: [string, string | null],
			posten: Position[],
			kleinunternehmer: boolean
		) {
			const e = erstelleEntwurf(db, 1, nutzerId);
			const { positionen } = parsePositionen(
				posten.map((p) => ({
					artikelId: null,
					artikelnummer: '',
					beschreibung: '',
					rabatt: '',
					...p
				})),
				kleinunternehmer
			);
			posten.forEach((p, i) => {
				if (p.satz !== undefined) positionen[i].steuersatzHundertstel = p.satz;
			});
			speichereEntwurf(db, 1, e.id, {
				kundeId,
				rechnungsdatum: datum,
				leistungVon: leistung[0],
				leistungBis: leistung[1],
				zahlungsbedingungId: 1,
				titel: 'Rechnung',
				einleitung: '',
				schlusstext: '',
				positionen,
				eRechnung: true
			});
			const ab = schliesseAb(db, 1, e.id, nutzerId);
			expect(ab, name).toMatchObject({ ok: true });
			const r = holeRechnung(db, 1, e.id)!;
			// XML gleich archivieren: Nur dann wird ein Storno ebenfalls als E-Rechnung ausgestellt
			expect(sichereXRechnung(db, ORDNER!, r, nutzerId), name).not.toBeNull();
			faelle.push({ name, beschreibung, id: r.id, nummer: r.nummer! });
			return r.id;
		}
		function storno(name: string, beschreibung: string, id: number) {
			const s = storniere(db, 1, id, 'Fehlerhafte Angaben', nutzerId);
			const r = holeRechnung(db, 1, s.id)!;
			expect(r.eRechnung, name).toBe(true);
			faelle.push({ name, beschreibung, id: r.id, nummer: r.nummer! });
		}

		const klein = rechnung(
			'kleinunternehmer-b2b',
			'Kleinunternehmer (§ 19 UStG), Firmenkunde, Rabatt, Leistungszeitraum, nur Steuernummer',
			firma,
			'2025-11-28',
			['2025-11-01', '2025-11-28'],
			[
				{
					bezeichnung: 'Workshop',
					menge: '1,5',
					einheitName: 'Std.',
					einheitCode: 'HUR',
					preis: '80',
					rabatt: '10'
				},
				{
					bezeichnung: 'Material',
					menge: '1',
					einheitName: 'pauschal',
					einheitCode: 'LS',
					preis: '25,50'
				}
			],
			true
		);
		storno('kleinunternehmer-storno', 'Stornorechnung (384) zur Kleinunternehmer-Rechnung', klein);

		// Ab hier mit USt-IdNr. (die Kleinunternehmer-Rechnung behält ihre Angaben im Abschluss)
		db.update(firmen).set({ ustIdnr: 'DE123456789' }).run();
		const regel = rechnung(
			'regel-b2b',
			'Regelbesteuert, Firmenkunde mit USt-IdNr., 19 % und 7 %, Rabatt',
			firma,
			'2026-11-02',
			['2026-10-01', '2026-10-31'],
			[
				{
					bezeichnung: 'Beratung',
					menge: '3',
					einheitName: 'Std.',
					einheitCode: 'HUR',
					preis: '95'
				},
				{
					bezeichnung: 'Fachbuch',
					menge: '2',
					einheitName: 'Stk.',
					einheitCode: 'H87',
					preis: '24,90',
					rabatt: '5',
					satz: 700
				}
			],
			false
		);
		storno(
			'regel-storno',
			'Stornorechnung (384) mit negativen Beträgen in zwei Steuersätzen',
			regel
		);
		rechnung(
			'regel-b2c',
			'Regelbesteuert, Privatkunde, ein Leistungstag',
			privat,
			'2026-11-03',
			['2026-11-03', null],
			[
				{
					bezeichnung: 'Fotoshooting',
					menge: '1',
					einheitName: 'pauschal',
					einheitCode: 'LS',
					preis: '249'
				}
			],
			false
		);
		rechnung(
			'regel-b2g',
			'Regelbesteuert, öffentlicher Auftraggeber mit Leitweg-ID',
			behoerde,
			'2026-11-04',
			['2026-10-01', '2026-10-31'],
			[
				{
					bezeichnung: 'Barrierefreiheits-Prüfung',
					menge: '12',
					einheitName: 'Std.',
					einheitCode: 'HUR',
					preis: '110'
				}
			],
			false
		);

		db.$client.close();
		writeFileSync(join(ORDNER!, 'faelle.json'), JSON.stringify(faelle, null, '\t'));
		expect(faelle).toHaveLength(6);
	});
});
