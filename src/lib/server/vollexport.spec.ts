import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { oeffneDatenbank, type DB } from './db/oeffnen';
import { richteEin } from './einrichtung';
import { firmen, kunden, nutzer, todos } from './db/schema';
import {
	erfasseZahlung,
	erstelleEntwurf,
	holeRechnung,
	schliesseAb,
	speichereEntwurf
} from './rechnungen';
import { sichereXRechnung } from './xrechnung';
import { speichereAusgabe } from './ausgaben';
import { speichereAnlage } from './anlagen';
import { speichereFinanzierung } from './finanzierungen';
import { speichereDatei, leseDatei } from './dateien';
import { setzeKurs } from './euer';
import {
	analysiereVollImport,
	importiereVoll,
	NICHT_EXPORTIERT,
	TABELLEN,
	vollExport
} from './vollexport';
import { leseZip } from './zipLesen';
import { erzeugeZip } from './zip';
import { parsePositionen } from '#lib/domain/rechnung.js';
import { validiereAusgabe } from '#lib/domain/ausgabe.js';
import { validiereAnlage } from '#lib/domain/afa.js';

async function instanz(name: string) {
	const db = oeffneDatenbank(':memory:');
	await richteEin(db, {
		firmenname: name,
		inhaberVorname: 'Erika',
		inhaberNachname: 'Muster',
		email: `${name}@example.org`,
		passwort: 'x'.repeat(12),
		naechsteRechnungsnummer: 89,
		naechsteKundennummer: 10032,
		kleinunternehmerSeit: '2023-01-01'
	});
	// alle Funktionen an (neue Konten haben einige aus)
	db.update(firmen).set({ deaktivierteModule: null }).run();
	return {
		db,
		basis: mkdtempSync(join(tmpdir(), `rs-${name}-`)),
		nutzerId: db.select().from(nutzer).get()!.id
	};
}

function befuelle(db: DB, basis: string, nutzerId: number) {
	db.update(firmen)
		.set({
			strasse: 'Weg 1',
			plz: '44793',
			ort: 'Bochum',
			iban: 'DE89 3704 0044 0532 0130 00',
			telefon: '0234 1',
			steuernummer: '350/123/45678'
		})
		.run();
	const kundeId = db
		.insert(kunden)
		.values({
			firmaId: 1,
			nummer: '10027',
			typ: 'firma',
			firmenname: 'Kunde; mit "Zeichen"\nund Umbruch',
			strasse: 'Allee 25',
			plz: '44789',
			ort: 'Bochum',
			email: 'kunde@example.org'
		})
		.returning()
		.get().id;
	const e = erstelleEntwurf(db, 1, nutzerId);
	const { positionen } = parsePositionen(
		[
			{
				artikelId: null,
				artikelnummer: '',
				bezeichnung: 'Workshop',
				beschreibung: '* fett **x**',
				menge: '1,5',
				einheitName: 'Std.',
				einheitCode: 'HUR',
				preis: '80',
				rabatt: ''
			}
		],
		true
	);
	speichereEntwurf(db, 1, e.id, {
		kundeId,
		rechnungsdatum: '2025-10-31',
		leistungVon: null,
		leistungBis: null,
		zahlungsbedingungId: 1,
		titel: 'Rechnung',
		einleitung: '',
		schlusstext: '',
		positionen,
		eRechnung: true
	});
	schliesseAb(db, 1, e.id, nutzerId);
	// E-Rechnung: XML wird archiviert und muss beim Umzug mitkommen
	expect(sichereXRechnung(db, basis, holeRechnung(db, 1, e.id)!, nutzerId)).not.toBeNull();
	erfasseZahlung(db, 1, e.id, { datum: '2025-11-05', betragCent: 12000, notiz: '' }, nutzerId);
	const PDF = Buffer.from('%PDF-1.4\nBeleg\n%%EOF');
	speichereAusgabe(
		db,
		basis,
		1,
		null,
		validiereAusgabe({
			nummer: '001',
			empfaenger: 'Netcup',
			beschreibung: 'Webhosting',
			belegdatum: '2025-09-20',
			bezahlt: 'on',
			zahlungsdatum: '2025-09-21',
			brutto: '36,27',
			steuersatz: '19'
		}).werte,
		[
			{ name: 'image.jpg', inhalt: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]) },
			{ name: 'r.pdf', inhalt: PDF }
		],
		nutzerId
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
		nutzerId
	);
	speichereFinanzierung(
		db,
		basis,
		1,
		null,
		{ datum: '2025-02-03', art: 'entnahme', betragCent: 200000, beschreibung: '' },
		[{ name: 'auszug.pdf', inhalt: PDF }],
		nutzerId
	);
	speichereDatei(db, basis, {
		firmaId: 1,
		besitzerTyp: 'firma',
		besitzerId: 1,
		art: 'logo',
		inhalt: Buffer.from('<svg/>'),
		name: 'logo.svg',
		mime: 'image/svg+xml'
	});
	setzeKurs(db, 1, 'CHF', 2025, 95238254, 'ESTV');
}

/** Tabelleninhalt ohne Spalten, die sich beim Umzug ändern dürfen. */
function inhalt(db: DB) {
	return Object.fromEntries(
		TABELLEN.map((t) => [
			t.name,
			(
				db.$client.prepare(`SELECT * FROM "${t.name}" ORDER BY rowid`).all() as Record<
					string,
					unknown
				>[]
			).map((r) => {
				const { pfad: _p, ...rest } = r;
				void _p;
				if (t.name === 'firmen') delete rest.email;
				return rest;
			})
		])
	);
}

describe('Vollexport/-import', () => {
	it('alle Tabellen sind erfasst oder bewusst ausgeschlossen', async () => {
		const { db } = await instanz('a');
		const alle = (
			db.$client.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as {
				name: string;
			}[]
		)
			.map((r) => r.name)
			.sort();
		expect(alle).toEqual([...TABELLEN.map((t) => t.name), ...NICHT_EXPORTIERT].sort());
	});

	it('Rundreise: Export aus A, Import in leere Instanz B ergibt dieselben Daten und Dateien', async () => {
		const a = await instanz('a');
		befuelle(a.db, a.basis, a.nutzerId);
		const { zip, manifest } = vollExport(a.db, a.basis, 1);
		expect(manifest.dateien).toBe(5);
		expect(manifest.warnungen).toEqual([]);

		const namen = leseZip(zip).map((d) => d.name);
		expect(namen).toContain('daten/rechnungen.csv');
		expect(namen.some((n) => /^rechnungen\/2025\/0089_.*\.xml$/.test(n))).toBe(true);
		expect(namen).toContain('belege/ausgaben/2025/001_Netcup_Webhosting.jpg');
		expect(namen).toContain('belege/ausgaben/2025/001_Netcup_Webhosting.pdf');
		expect(namen).toContain('belege/finanzierungen/2025/2025-02-03_Privatentnahme.pdf');
		expect(namen.some((n) => n.startsWith('daten/nutzer') || n.startsWith('daten/sitzungen'))).toBe(
			false
		);

		const b = await instanz('b');
		const ordner = join(b.basis, 'import-tmp', 'x');
		mkdirSync(ordner, { recursive: true });
		const pfad = join(ordner, 'export.zip');
		writeFileSync(pfad, zip);
		const analyse = analysiereVollImport(b.db, 1, pfad);
		expect(analyse.fehler).toEqual([]);
		importiereVoll(b.db, 1, b.basis, pfad, b.nutzerId);

		expect(inhalt(b.db)).toEqual(inhalt(a.db));
		const rb = holeRechnung(b.db, 1, 1)!;
		expect(rb.eRechnung).toBe(true);
		expect(
			sichereXRechnung(b.db, b.basis, rb, null)!.inhalt.equals(
				sichereXRechnung(a.db, a.basis, holeRechnung(a.db, 1, 1)!, null)!.inhalt
			)
		).toBe(true);
		for (const d of b.db.$client.prepare('SELECT id FROM dateien').all() as { id: number }[]) {
			const x = leseDatei(b.db, b.basis, d.id);
			expect(x.unveraendert).toBe(true);
			expect(x.inhalt.equals(leseDatei(a.db, a.basis, d.id).inhalt)).toBe(true);
		}
		// zweiter Import: Instanz ist nicht mehr leer
		expect(analysiereVollImport(b.db, 1, pfad).fehler.join(' ')).toMatch(/bereits Daten/);
	});

	it('v2: fehlende Tabelle oder Zeilen und fehlende Kennzahlen sind Fehler, kein Hinweis', async () => {
		const a = await instanz('a');
		befuelle(a.db, a.basis, a.nutzerId);
		const { zip } = vollExport(a.db, a.basis, 1);
		const b = await instanz('b');
		const umpacken = (name: string, aendere: (e: { name: string; inhalt: Buffer }[]) => void) => {
			const eintraege = leseZip(zip).map((e) => ({ name: e.name, inhalt: e.inhalt() }));
			aendere(eintraege);
			const pfad = join(b.basis, name);
			writeFileSync(pfad, erzeugeZip(eintraege));
			return pfad;
		};
		const ohneTabelle = umpacken('ohne.zip', (e) =>
			e.splice(
				e.findIndex((x) => x.name === 'daten/kunden.csv'),
				1
			)
		);
		expect(analysiereVollImport(b.db, 1, ohneTabelle).fehler.join(' ')).toMatch(
			/kunden\.csv fehlt/
		);
		const gekuerzt = umpacken('kurz.zip', (e) => {
			const k = e.find((x) => x.name === 'daten/rechnungen.csv')!;
			k.inhalt = Buffer.from(
				k.inhalt.toString('utf8').split(String.fromCharCode(10))[0] + String.fromCharCode(10)
			);
		});
		expect(analysiereVollImport(b.db, 1, gekuerzt).fehler.join(' ')).toMatch(
			/rechnungen\.csv hat 0 statt/
		);
		const ohneKennzahlen = umpacken('ohne-kennzahlen.zip', (e) => {
			const m = e.find((x) => x.name === 'manifest.json')!;
			const j = JSON.parse(m.inhalt.toString('utf8'));
			delete j.kennzahlen;
			m.inhalt = Buffer.from(JSON.stringify(j));
		});
		expect(analysiereVollImport(b.db, 1, ohneKennzahlen).fehler.join(' ')).toMatch(
			/Kennzahlen fehlen/
		);
		// Der Import selbst prüft dasselbe, auch ohne vorherige Analyse
		for (const kaputt of [ohneTabelle, gekuerzt, ohneKennzahlen])
			expect(() => importiereVoll(b.db, 1, b.basis, kaputt, b.nutzerId)).toThrow();
		expect(b.db.select().from(kunden).all()).toEqual([]);
	});

	it('importiert nicht in eine Instanz mit Notizen, Aufgaben oder Zeiten', async () => {
		const a = await instanz('a');
		const b = await instanz('b');
		const pfad = join(b.basis, 'leer.zip');
		writeFileSync(pfad, vollExport(a.db, a.basis, 1).zip);
		expect(analysiereVollImport(b.db, 1, pfad).fehler).toEqual([]);
		b.db.insert(todos).values({ firmaId: 1, titel: 'Offen' }).run();
		expect(analysiereVollImport(b.db, 1, pfad).fehler.join(' ')).toMatch(/bereits Daten/);
	});

	it('lehnt fremde Dateien ab', async () => {
		const b = await instanz('b');
		const pfad = join(b.basis, 'x.zip');
		writeFileSync(pfad, Buffer.from('kein zip'));
		expect(analysiereVollImport(b.db, 1, pfad).fehler[0]).toMatch(/ZIP/);
	});
});
