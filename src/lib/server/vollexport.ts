/**
 * Vollständiger Export und Import zwischen Rechenschaft-Instanzen (Umzug, Wiederherstellung).
 *
 * Export (ZIP):
 *   manifest.json              Format, App-Version, Schemastand, Zeilen je Tabelle
 *   LIESMICH.txt               Erklärung der Spalten und Konventionen
 *   daten/<tabelle>.csv        alle Daten und Einstellungen, eine CSV je Tabelle
 *   belege/…, rechnungen/…     alle Dateien mit sprechenden Namen (Spalte „datei“ in dateien.csv)
 *
 * Import: nur in eine frisch eingerichtete, leere Instanz (keine Kunden, Artikel, Rechnungen,
 * Ausgaben, Anlagen, Finanzierungen). Zusammenführen mit vorhandenen Daten ist bewusst nicht
 * vorgesehen – es drohen doppelte Rechnungsnummern. Benutzerkonto und Sitzungen werden weder
 * exportiert noch überschrieben.
 */
import { leseImportDatei } from './importDatei';
import { posix } from 'node:path';
import type { DB } from './db/oeffnen';
import { entferneAusAblage, leseDatei, schreibeAufPlatte, sha256 } from './dateien';
import { leseCsv, schreibeCsv, type CsvWert } from './csv';
import { erzeugeZip, zipTeile, type ZipEintrag } from './zip';
import { leseZip } from './zipLesen';
import { endung, sichererName } from './belegExport';
import { listeRechnungen } from './rechnungen';
import { APP_VERSION } from './version';
import { kundenName } from '#lib/domain/kunde.js';
import { kennzahlen, vergleicheKennzahlen, type Kennzahlen } from './kennzahlen';
import { FINANZIERUNGSARTEN, type FinanzierungsArt } from '#lib/domain/euer.js';

export const EXPORT_FORMAT = 'rechenschaft-export';
/** 2: Manifest mit Prüfsummen je Datei und Kennzahlen zum Abgleich (docs/ARCHIVFORMAT.md). */
export const EXPORT_VERSION = 2;

const ueberKunde = 'kunde_id IN (SELECT id FROM kunden WHERE firma_id = ?)';
const ueberRechnung = 'rechnung_id IN (SELECT id FROM rechnungen WHERE firma_id = ?)';

/** Reihenfolge = Einfügereihenfolge beim Import (Eltern vor Kindern). */
export const TABELLEN: { name: string; filter: string }[] = [
	{ name: 'firmen', filter: 'id = ?' },
	{ name: 'auswahllisten', filter: 'firma_id = ?' },
	{ name: 'einheiten', filter: 'firma_id = ?' },
	{ name: 'zahlungsbedingungen', filter: 'firma_id = ?' },
	{ name: 'steuerstatus', filter: 'firma_id = ?' },
	{ name: 'nummernkreise', filter: 'firma_id = ?' },
	{ name: 'textbausteine', filter: 'firma_id = ?' },
	{ name: 'vorlagen', filter: 'firma_id = ?' },
	{ name: 'kunden', filter: 'firma_id = ?' },
	{ name: 'ansprechpartner', filter: ueberKunde },
	{ name: 'notizen', filter: 'firma_id = ?' },
	{ name: 'vereinbarungen', filter: 'firma_id = ?' },
	{ name: 'artikel', filter: 'firma_id = ?' },
	{ name: 'rechnungen', filter: 'firma_id = ?' },
	{ name: 'positionen', filter: ueberRechnung },
	{ name: 'zahlungen', filter: ueberRechnung },
	{ name: 'angebote', filter: 'firma_id = ?' },
	{
		name: 'angebot_positionen',
		filter: 'angebot_id IN (SELECT id FROM angebote WHERE firma_id = ?)'
	},
	{ name: 'ausgaben', filter: 'firma_id = ?' },
	{ name: 'anlagen', filter: 'firma_id = ?' },
	{ name: 'finanzierungen', filter: 'firma_id = ?' },
	{ name: 'wechselkurse', filter: 'firma_id = ?' },
	{ name: 'steuerschaetzungen', filter: 'firma_id = ?' },
	{ name: 'todos', filter: 'firma_id = ?' },
	{ name: 'zeiten', filter: 'firma_id = ?' },
	{ name: 'benachrichtigung_einstellungen', filter: 'firma_id = ?' },
	{ name: 'dateien', filter: 'firma_id = ?' },
	{ name: 'aktivitaeten', filter: 'firma_id = ?' }
];
/** Nicht exportiert: Zugangsdaten, Sitzungen, interne Verwaltung. */
export const NICHT_EXPORTIERT = [
	'nutzer',
	'sitzungen',
	'anmeldevorgaenge',
	'vertraute_geraete',
	'einladungen',
	'passwort_links',
	'instanz_einstellungen',
	'__drizzle_migrations',
	'sqlite_sequence',
	// gerätebezogen bzw. flüchtig: Push-Abos hängen an den VAPID-Schlüsseln dieser Instanz
	'push_abos',
	'benachrichtigungen',
	// Sicherheits- und Betriebsprotokolle dieser Instanz
	'anmeldungen',
	'fehlerprotokoll',
	'ereignisse',
	// Sicherung dieser Installation: Zugangsdaten und Verlauf, gehören nicht in einen Export
	'sicherung_einstellungen',
	'sicherung_ziele',
	'sicherung_laeufe'
];

/** Fachdaten, die beim Import noch nicht vorhanden sein dürfen. */
const MUSS_LEER_SEIN = [
	'kunden',
	'artikel',
	'rechnungen',
	'angebote',
	'ausgaben',
	'anlagen',
	'finanzierungen',
	'notizen',
	'todos',
	'zeiten'
];

type Spalte = { name: string; type: string; notnull: number; dflt_value: unknown };
const spaltenVon = (db: DB, t: string) =>
	db.$client.prepare(`PRAGMA table_info("${t}")`).all() as Spalte[];
/** Zeitstempel (ms) in Spalten wie erstellt_am werden als ISO-Zeit exportiert – lesbarer. */
const istZeitstempel = (s: Spalte) => s.type.toUpperCase() === 'INTEGER' && s.name.endsWith('_am');

/** Leer = keine Fachdaten; dann ist ein Vollimport möglich und der Startdialog sinnvoll. */
export function istLeer(db: DB, firmaId: number) {
	return MUSS_LEER_SEIN.every(
		(t) =>
			(
				db.$client.prepare(`SELECT count(*) AS n FROM "${t}" WHERE firma_id = ?`).get(firmaId) as {
					n: number;
				}
			).n === 0
	);
}

// ------------------------------------------------------------------ Export

function dateiNamen(db: DB, firmaId: number) {
	const q = <T>(sql: string) => db.$client.prepare(sql).all(firmaId) as T[];
	const ausgaben = new Map(
		q<{ id: number; nummer: string; empfaenger: string; beschreibung: string; datum: string }>(
			'SELECT id, nummer, empfaenger, beschreibung, coalesce(zahlungsdatum, belegdatum) AS datum FROM ausgaben WHERE firma_id = ?'
		).map((a) => [a.id, a])
	);
	const anlagen = new Map(
		q<{ id: number; bezeichnung: string; anschaffungsdatum: string }>(
			'SELECT id, bezeichnung, anschaffungsdatum FROM anlagen WHERE firma_id = ?'
		).map((a) => [a.id, a])
	);
	const finanz = new Map(
		q<{ id: number; datum: string; art: FinanzierungsArt }>(
			'SELECT id, datum, art FROM finanzierungen WHERE firma_id = ?'
		).map((a) => [a.id, a])
	);
	const rechnungen = new Map(listeRechnungen(db, firmaId).map((r) => [r.id, r]));
	const kunden = new Map(
		(db.$client.prepare('SELECT * FROM kunden WHERE firma_id = ?').all(firmaId) as never[]).map(
			(k: { id: number; nummer: string }) => [k.id, k]
		)
	);
	const vergeben = new Set<string>();
	return (d: {
		id: number;
		besitzer_typ: string;
		besitzer_id: number;
		art: string;
		original_name: string;
		mime: string;
	}) => {
		let ordner = 'sonstige';
		let stamm = `${d.id}_${d.original_name.replace(/\.[^.]+$/, '')}`;
		const jahr = (iso?: string | null) => (iso ? iso.slice(0, 4) : 'ohne-datum');
		if (d.besitzer_typ === 'ausgabe' && ausgaben.has(d.besitzer_id)) {
			const a = ausgaben.get(d.besitzer_id)!;
			ordner = `belege/ausgaben/${jahr(a.datum)}`;
			stamm = [a.nummer, a.empfaenger, a.beschreibung].filter(Boolean).join('_');
		} else if (d.besitzer_typ === 'anlage' && anlagen.has(d.besitzer_id)) {
			const a = anlagen.get(d.besitzer_id)!;
			ordner = `belege/anlagen/${jahr(a.anschaffungsdatum)}`;
			stamm = `${a.anschaffungsdatum}_${a.bezeichnung}`;
		} else if (d.besitzer_typ === 'finanzierung' && finanz.has(d.besitzer_id)) {
			const f = finanz.get(d.besitzer_id)!;
			ordner = `belege/finanzierungen/${jahr(f.datum)}`;
			stamm = `${f.datum}_${FINANZIERUNGSARTEN[f.art]?.titel ?? f.art}`;
		} else if (d.besitzer_typ === 'rechnung' && rechnungen.has(d.besitzer_id)) {
			const r = rechnungen.get(d.besitzer_id)!;
			ordner = `rechnungen/${jahr(r.rechnungsdatum)}`;
			stamm = [
				r.nummer ?? `Entwurf-${r.id}`,
				r.kundeName,
				d.art === 'original_pdf' ? 'original' : ''
			]
				.filter(Boolean)
				.join('_');
		} else if (d.besitzer_typ === 'firma') {
			ordner = 'einstellungen';
			stamm = `${d.art}_${d.id}`;
		} else if (d.besitzer_typ === 'kunde' && kunden.has(d.besitzer_id)) {
			const k = kunden.get(d.besitzer_id)! as never;
			ordner = 'kunden';
			stamm = `${(k as { nummer: string }).nummer}_${kundenName(k)}`;
		}
		const ext = endung(d.original_name, d.mime);
		const basis = `${ordner}/${sichererName(stamm)}`;
		let pfad = `${basis}${ext}`;
		for (let n = 2; vergeben.has(pfad.toLowerCase()); n++) pfad = `${basis}_${n}${ext}`;
		vergeben.add(pfad.toLowerCase());
		return pfad;
	};
}

const LIESMICH = `Rechenschaft – vollständiger Export
===================================

Inhalt
- daten/<tabelle>.csv: alle Daten und Einstellungen, eine Datei je Tabelle.
  Semikolon-getrennt, UTF-8. Leeres Feld = kein Wert (NULL), "" = leerer Text.
- belege/, rechnungen/, einstellungen/: alle Dateien, benannt nach Beleg-Nr., Empfänger, Datum.
  Bei E-Rechnungen liegt neben dem PDF die XRechnung (.xml) – unverändert, wie ausgestellt.
  Die Zuordnung steht in daten/dateien.csv (Spalte "datei"), die Prüfsumme in "sha256".
- manifest.json: Version, Erstellungszeit, Zeilen je Tabelle, Prüfsumme jeder Datei, Profilstände
  der E-Rechnungen und Kennzahlen (offene Posten, EÜR, DATEV) zum Abgleich nach dem Import.
  Ausführliche Beschreibung: docs/ARCHIVFORMAT.md im Quelltext von Rechenschaft.

Konventionen in den CSV-Dateien
- *_cent: Geldbeträge in Cent (12345 = 123,45 €)
- *_hundertstel: Prozent in Hundertstel (1900 = 19 %)
- menge_zehntausendstel: Mengen in Zehntausendstel (15000 = 1,5)
- kurs_e8: Wechselkurs × 100.000.000 (95238254 = 0,95238254)
- Kalenderdaten als JJJJ-MM-TT, Zeitstempel (*_am) als ISO-Zeit in UTC
- JSON-Spalten (Schnappschüsse, Vorlagen) enthalten den gespeicherten Stand unverändert

Nicht enthalten: Benutzerkonto (Passwort) und Anmeldesitzungen.

Wiederherstellen: Rechenschaft neu einrichten, dann auf der Willkommensseite (oder unter
Einstellungen → Import & Export) "Rechenschaft-Import" wählen. Nur in eine leere Instanz.
`;

/** Eine Tabelle des Exports: Spaltenkopf und Zeilen (wie in der CSV). */
interface ExportTabelle {
	name: string;
	kopf: string[];
	zeilen: CsvWert[][];
}

/**
 * Sammelt alle Daten einer Firma wie für den Export: Tabellen mit Werten wie in der CSV und die
 * Dateien mit ihrem Namen im Export (gelesen wird erst bei Bedarf).
 */
function sammle(db: DB, basis: string, firmaId: number) {
	const tabellen: ExportTabelle[] = [];
	const dateien: { name: string; id: number }[] = [];
	const name = dateiNamen(db, firmaId);
	for (const t of TABELLEN) {
		const spalten = spaltenVon(db, t.name);
		const rows = db.$client
			.prepare(`SELECT * FROM "${t.name}" WHERE ${t.filter} ORDER BY rowid`)
			.all(firmaId) as Record<string, CsvWert>[];
		const kopf = spalten.map((s) => s.name).filter((n) => !(t.name === 'dateien' && n === 'pfad'));
		if (t.name === 'dateien') kopf.push('datei');
		const zeilen: CsvWert[][] = rows.map((r) => {
			const extra: Record<string, CsvWert> = {};
			if (t.name === 'dateien') {
				const d = r as unknown as Parameters<typeof name>[0] & { id: number };
				extra.datei = name(d);
				dateien.push({ name: extra.datei, id: d.id });
			}
			return kopf.map((k) => {
				if (k in extra) return extra[k];
				const s = spalten.find((x) => x.name === k)!;
				const v = r[k];
				return istZeitstempel(s) && typeof v === 'number' ? new Date(v).toISOString() : v;
			});
		});
		tabellen.push({ name: t.name, kopf, zeilen });
	}
	return { tabellen, dateien, lese: (id: number) => leseDatei(db, basis, id) };
}

/** Spezifikationskennung (BT-24) einer XRechnung in CII, z. B. …#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0 */
const PROFIL = /<ram:GuidelineSpecifiedDocumentContextParameter>\s*<ram:ID>([^<]+)<\/ram:ID>/;

function schemaStand(db: DB): number | null {
	const m = db.$client
		.prepare('SELECT created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 1')
		.get() as { created_at: number } | undefined;
	return m?.created_at ?? null;
}

/**
 * Einträge des Vollexports als Generator: Dateien werden einzeln gelesen (entschlüsselt) und gleich
 * weitergegeben, das Manifest folgt am Ende, wenn alle Prüfsummen bekannt sind. Der Import findet
 * manifest.json an beliebiger Stelle. So braucht ein großer Export nur Speicher für eine Datei.
 */
export function vollExportEintraege(
	db: DB,
	basis: string,
	firmaId: number,
	/** Kennung der Sicherung, zu der dieser Export gehört (sonst leer) */
	generation?: string
) {
	const jetzt = new Date();
	const ergebnis: { manifest?: Manifest } = {};
	function* eintraege(): Generator<ZipEintrag> {
		const warnungen: string[] = [];
		const g = sammle(db, basis, firmaId);
		// Im selben Zug wie die Tabellen: Später könnten sich die Daten schon geändert haben
		const zahlen = kennzahlen(db, firmaId);
		const hashes: Record<string, string> = {};
		const profile: Record<string, number> = {};
		yield { name: 'LIESMICH.txt', inhalt: Buffer.from(LIESMICH, 'utf8'), datum: jetzt };
		let enthalten = 0;
		for (const d of g.dateien) {
			let gelesen: ReturnType<typeof g.lese>;
			try {
				gelesen = g.lese(d.id);
			} catch {
				// Außerhalb der App gelöscht oder unlesbar: Der Rest kommt trotzdem heraus (auch in die
				// Sicherung); ein Import dieses Exports lehnt ihn mit „Datei fehlt im Export“ ab.
				warnungen.push(`${d.name}: Datei fehlt in der Ablage oder ist nicht lesbar`);
				continue;
			}
			enthalten++;
			if (!gelesen.unveraendert) warnungen.push(`${d.name}: Prüfsumme weicht ab`);
			hashes[d.name] = gelesen.datei.sha256;
			if (gelesen.datei.art === 'erechnung_xml') {
				const profil = PROFIL.exec(gelesen.inhalt.toString('utf8'))?.[1] ?? 'unbekannt';
				profile[profil] = (profile[profil] ?? 0) + 1;
			}
			yield { name: d.name, inhalt: gelesen.inhalt, datum: gelesen.datei.erstelltAm };
		}
		for (const t of g.tabellen)
			yield {
				name: `daten/${t.name}.csv`,
				inhalt: Buffer.from(schreibeCsv(t.kopf, t.zeilen), 'utf8'),
				datum: jetzt
			};
		const manifest: Manifest = {
			format: EXPORT_FORMAT,
			version: EXPORT_VERSION,
			app: APP_VERSION,
			schemaStand: schemaStand(db),
			erstelltAm: jetzt.toISOString(),
			...(generation ? { generation } : {}),
			tabellen: Object.fromEntries(g.tabellen.map((t) => [t.name, t.zeilen.length])),
			dateien: enthalten,
			hashes,
			profile,
			kennzahlen: zahlen,
			warnungen
		};
		ergebnis.manifest = manifest;
		yield {
			name: 'manifest.json',
			inhalt: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'),
			datum: jetzt
		};
	}
	return { eintraege: eintraege(), ergebnis };
}

/** Vollexport als ZIP-Strom (Teile), z. B. für die Sicherung oder den Download */
export function vollExportStrom(db: DB, basis: string, firmaId: number, generation?: string) {
	const { eintraege, ergebnis } = vollExportEintraege(db, basis, firmaId, generation);
	return { teile: zipTeile(eintraege), ergebnis };
}

/** Vollexport als Buffer (kleine Bestände, Tests) */
export function vollExport(db: DB, basis: string, firmaId: number) {
	const { eintraege, ergebnis } = vollExportEintraege(db, basis, firmaId);
	const zip = erzeugeZip(eintraege);
	return { zip, manifest: ergebnis.manifest! };
}

// ------------------------------------------------------------------ Import

export interface Manifest {
	format: string;
	version: number;
	app?: string;
	schemaStand?: number | null;
	erstelltAm?: string;
	/** Nur in Sicherungen: dieselbe Kennung wie im Manifest des Datenstands */
	generation?: string;
	tabellen?: Record<string, number>;
	dateien?: number;
	/** ab Version 2: SHA-256 je Datei (Name im Export → Prüfsumme) */
	hashes?: Record<string, string>;
	/** ab Version 2: Profilstände der archivierten E-Rechnungen (Spezifikationskennung → Anzahl) */
	profile?: Record<string, number>;
	/** ab Version 2: Kennzahlen zum Abgleich nach dem Import (kennzahlen.ts) */
	kennzahlen?: Kennzahlen;
	warnungen?: string[];
}

/** Inhalt eines Exports – aus einer ZIP-Datei oder direkt aus einer Datenbank (Übernahme). */
export interface Paket {
	manifest: Manifest;
	tabellen: Map<string, { kopf: string[]; zeilen: (string | null)[][] }>;
	dateien: Map<string, () => Buffer>;
}

/** Paket direkt aus einer Datenbank (ohne ZIP): für die Übernahme eines Datenordners. */
export function paketAusDatenbank(db: DB, basis: string, firmaId: number): Paket {
	const g = sammle(db, basis, firmaId);
	const text = (v: CsvWert) => (v === null || v === undefined ? null : String(v));
	return {
		manifest: {
			format: EXPORT_FORMAT,
			version: EXPORT_VERSION,
			schemaStand: schemaStand(db),
			tabellen: Object.fromEntries(g.tabellen.map((t) => [t.name, t.zeilen.length])),
			dateien: g.dateien.length
		},
		tabellen: new Map(
			g.tabellen.map((t) => [t.name, { kopf: t.kopf, zeilen: t.zeilen.map((z) => z.map(text)) }])
		),
		dateien: new Map(g.dateien.map((d) => [d.name, () => g.lese(d.id).inhalt]))
	};
}

export function leseExport(zipPfad: string): Paket {
	const eintraege = leseZip(leseImportDatei(zipPfad));
	// manifest.json auch akzeptieren, wenn der Export in einem Ordner neu gepackt wurde
	const m = eintraege
		.filter((e) => posix.basename(e.name) === 'manifest.json')
		.sort((a, b) => a.name.length - b.name.length)[0];
	if (!m) throw new Error('Keine manifest.json gefunden – ist das ein Rechenschaft-Export?');
	const prefix = m.name.slice(0, -'manifest.json'.length);
	const manifest = JSON.parse(m.inhalt().toString('utf8'));
	const tabellen = new Map<string, { kopf: string[]; zeilen: (string | null)[][] }>();
	const dateien = new Map<string, () => Buffer>();
	for (const e of eintraege) {
		if (!e.name.startsWith(prefix)) continue;
		const rel = e.name.slice(prefix.length);
		const t = /^daten\/([a-z_]+)\.csv$/.exec(rel);
		if (t) tabellen.set(t[1], leseCsv(e.inhalt().toString('utf8')));
		else dateien.set(rel, e.inhalt);
	}
	return { manifest, tabellen, dateien };
}

export function analysiereVollImport(
	db: DB,
	firmaId: number,
	quelle: string | Paket,
	/** Aus einer Exportdatei (dann gilt ihr Manifest als Vertrag), nicht direkt aus einer Datenbank */
	ausDatei = typeof quelle === 'string'
) {
	const fehler: string[] = [];
	const hinweise: string[] = [];
	let g: Paket;
	try {
		g = typeof quelle === 'string' ? leseExport(quelle) : quelle;
	} catch (e) {
		return { fehler: [(e as Error).message], hinweise, tabellen: [], manifest: null, dateien: 0 };
	}
	if (g.manifest.format !== EXPORT_FORMAT) fehler.push('Die Datei ist kein Rechenschaft-Export.');
	if (g.manifest.version > EXPORT_VERSION)
		fehler.push(
			'Der Export stammt aus einer neueren Rechenschaft-Version – bitte zuerst aktualisieren.'
		);

	for (const t of MUSS_LEER_SEIN) {
		const n = (
			db.$client.prepare(`SELECT count(*) AS n FROM "${t}" WHERE firma_id = ?`).get(firmaId) as {
				n: number;
			}
		).n;
		if (n > 0)
			fehler.push(
				`In dieser Instanz gibt es bereits Daten (${t}: ${n}). Der Import ist nur in eine frisch eingerichtete, leere Instanz möglich – ein zweiter Import würde alles doppelt anlegen.`
			);
	}

	const tabellen = TABELLEN.map((t) => {
		const csv = g.tabellen.get(t.name);
		const ziel = spaltenVon(db, t.name).map((s) => s.name);
		if (!csv) {
			hinweise.push(`${t.name}.csv fehlt im Export – Tabelle bleibt leer bzw. unverändert.`);
			return { name: t.name, zeilen: 0 };
		}
		const unbekannt = csv.kopf.filter(
			(k) => !ziel.includes(k) && !(t.name === 'dateien' && k === 'datei')
		);
		if (unbekannt.length)
			fehler.push(
				`${t.name}: unbekannte Spalten ${unbekannt.join(', ')} – Export aus einer neueren Version?`
			);
		const fehlend = ziel.filter(
			(k) => !csv.kopf.includes(k) && !(t.name === 'dateien' && k === 'pfad')
		);
		if (fehlend.length)
			hinweise.push(
				`${t.name}: Spalten ${fehlend.join(', ')} fehlen – Standardwerte werden gesetzt.`
			);
		return { name: t.name, zeilen: csv.zeilen.length };
	});

	// Ab Version 2 ist das Manifest vollständig: dann gilt es als Vertrag (Prüfberichte 23.11.2026)
	if (ausDatei && g.manifest.version >= 2) {
		if (!g.manifest.kennzahlen)
			fehler.push('Das Manifest ist unvollständig (Kennzahlen fehlen) – Export beschädigt?');
		for (const [name, anzahl] of Object.entries(g.manifest.tabellen ?? {})) {
			const csv = g.tabellen.get(name);
			if (!csv) fehler.push(`${name}.csv fehlt, steht aber im Manifest – Export unvollständig.`);
			else if (csv.zeilen.length !== anzahl)
				fehler.push(
					`${name}.csv hat ${csv.zeilen.length} statt ${anzahl} Zeilen – Export unvollständig.`
				);
		}
		if (!g.manifest.tabellen) fehler.push('Das Manifest nennt keine Tabellen – Export beschädigt?');
	}

	const d = g.tabellen.get('dateien');
	if (d) {
		const iDatei = d.kopf.indexOf('datei');
		for (const z of d.zeilen)
			if (!z[iDatei] || !g.dateien.has(z[iDatei]!))
				fehler.push(`Datei fehlt im Export: ${z[iDatei] ?? '(ohne Namen)'}`);
	}
	return {
		fehler: [...new Set(fehler)],
		hinweise,
		tabellen,
		manifest: { app: g.manifest.app ?? '', erstelltAm: g.manifest.erstelltAm ?? '' },
		dateien: d?.zeilen.length ?? 0
	};
}

export type VollImportAnalyse = ReturnType<typeof analysiereVollImport>;

/** Vorhandene Standard-Einstellungen der frischen Instanz, die durch den Export ersetzt werden. */
const ERSETZEN = [
	'aktivitaeten',
	'dateien',
	'textbausteine',
	'nummernkreise',
	'vorlagen',
	'zahlungsbedingungen',
	'einheiten',
	'auswahllisten',
	'steuerstatus',
	'wechselkurse',
	'steuerschaetzungen'
];

/**
 * Importiert alles in einer Transaktion. Danach – noch vor dem Festschreiben – werden die Kennzahlen
 * der Instanz mit denen der Quelle verglichen (`erwartet`, sonst aus dem Manifest ab Version 2).
 * Weicht etwas ab, wird nichts übernommen. Geschriebene Dateien ohne Datensatz räumt das tägliche
 * Aufräumen als verwaist weg.
 */
export function importiereVoll(
	db: DB,
	firmaId: number,
	basis: string,
	quelle: string | Paket,
	nutzerId: number,
	erwartet?: Kennzahlen
) {
	const g = typeof quelle === 'string' ? leseExport(quelle) : quelle;
	const a = analysiereVollImport(db, firmaId, g, typeof quelle === 'string');
	if (a.fehler.length) throw new Error(a.fehler.join(' '));
	const soll = erwartet ?? g.manifest.kennzahlen;
	const ergebnis: Record<string, number> = {};
	// Bei Ablehnung (Prüfsumme, Verweise, Kennzahlen) auch die schon geschriebenen Dateien entfernen
	const geschrieben: string[] = [];

	try {
		db.transaction(() => {
			const c = db.$client;
			for (const t of ERSETZEN) c.prepare(`DELETE FROM "${t}" WHERE firma_id = ?`).run(firmaId);

			for (const t of TABELLEN) {
				const csv = g.tabellen.get(t.name);
				if (!csv) continue;
				const spalten = spaltenVon(db, t.name);
				const wert = (s: Spalte, roh: string | null): unknown => {
					if (roh === null) return null;
					if (s.type.toUpperCase() !== 'INTEGER') return roh;
					if (istZeitstempel(s) && /^\d{4}-\d{2}-\d{2}T/.test(roh)) {
						const ms = Date.parse(roh);
						if (Number.isNaN(ms)) throw new Error(`${t.name}.${s.name}: ungültige Zeit „${roh}“`);
						return ms;
					}
					const n = Number(roh);
					if (!Number.isFinite(n)) throw new Error(`${t.name}.${s.name}: „${roh}“ ist keine Zahl`);
					return n;
				};
				for (const z of csv.zeilen) {
					const zeile: Record<string, unknown> = {};
					csv.kopf.forEach((k, i) => {
						const s = spalten.find((x) => x.name === k);
						if (s) zeile[k] = wert(s, z[i] ?? null);
					});
					if ('firma_id' in zeile) zeile.firma_id = firmaId;
					if (t.name === 'aktivitaeten' && zeile.nutzer_id !== null) zeile.nutzer_id = nutzerId;
					if (t.name === 'dateien') {
						const pfad = z[csv.kopf.indexOf('datei')]!;
						const inhalt = g.dateien.get(pfad)!();
						if (sha256(inhalt) !== zeile.sha256)
							throw new Error(`${pfad}: Prüfsumme stimmt nicht – Export beschädigt?`);
						const jahr = new Date((zeile.erstellt_am as number) ?? Date.now()).getFullYear();
						zeile.pfad = schreibeAufPlatte(
							basis,
							String(zeile.art),
							String(zeile.original_name || posix.basename(pfad)),
							inhalt,
							jahr
						);
						geschrieben.push(String(zeile.pfad));
					}
					if (t.name === 'firmen') {
						delete zeile.id;
						const k = Object.keys(zeile);
						c.prepare(
							`UPDATE firmen SET ${k.map((x) => `"${x}" = @${x}`).join(', ')} WHERE id = @__id`
						).run({ ...zeile, __id: firmaId });
					} else {
						const k = Object.keys(zeile);
						c.prepare(
							`INSERT INTO "${t.name}" (${k.map((x) => `"${x}"`).join(', ')}) VALUES (${k.map((x) => `@${x}`).join(', ')})`
						).run(zeile);
					}
				}
				ergebnis[t.name] = csv.zeilen.length;
			}
			const fk = c.prepare('PRAGMA foreign_key_check').all();
			if (fk.length)
				throw new Error(
					`Verweise im Export sind unvollständig (${fk.length} Fehler) – nichts importiert.`
				);
			if (soll) {
				const abweichungen = vergleicheKennzahlen(soll, kennzahlen(db, firmaId));
				if (abweichungen.length)
					throw new Error(
						`Nach dem Import stimmen die Zahlen nicht mit der Quelle überein – nichts übernommen. ${abweichungen.join(' ')}`
					);
			}
		});
	} catch (e) {
		for (const rel of geschrieben) entferneAusAblage(basis, rel);
		throw e;
	}
	return ergebnis;
}
