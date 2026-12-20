/**
 * Datenbankschema (SQLite via Drizzle).
 *
 * Konventionen:
 * - Geldbeträge: Integer in Cent.
 * - Mengen: Integer in Zehntausendstel (1,5 Stk. = 15000), da SQLite kein DECIMAL kennt.
 * - Prozentwerte (Rabatt, Steuersatz): Integer in Hundertstel-Prozent (19 % = 1900).
 * - Kalenderdaten (Rechnungsdatum usw.): Text "YYYY-MM-DD".
 * - Zeitstempel: Integer (Unix-Millisekunden).
 * - Jede fachliche Tabelle hat firma_id – vorbereitet für mehrere Firmen, aktuell immer 1.
 */
import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text, uniqueIndex, index } from 'drizzle-orm/sqlite-core';

const id = () => integer('id').primaryKey({ autoIncrement: true });
const firmaId = () =>
	integer('firma_id')
		.notNull()
		.references(() => firmen.id);
const zeitstempel = {
	erstelltAm: integer('erstellt_am', { mode: 'timestamp_ms' })
		.notNull()
		.default(sql`(unixepoch('subsec') * 1000)`),
	geaendertAm: integer('geaendert_am', { mode: 'timestamp_ms' })
		.notNull()
		.default(sql`(unixepoch('subsec') * 1000)`)
};

// ---------------------------------------------------------------- Firma & Nutzer

export const firmen = sqliteTable('firmen', {
	id: id(),
	name: text('name').notNull(),
	/** Nur für das reine Admin-Konto: keine Geschäftsdaten, Fach-Seiten gesperrt. */
	verwaltung: integer('verwaltung', { mode: 'boolean' }).notNull().default(false),
	inhaberVorname: text('inhaber_vorname').notNull().default(''),
	inhaberNachname: text('inhaber_nachname').notNull().default(''),
	strasse: text('strasse').notNull().default(''),
	plz: text('plz').notNull().default(''),
	ort: text('ort').notNull().default(''),
	land: text('land').notNull().default('DE'),
	email: text('email').notNull().default(''),
	telefon: text('telefon').notNull().default(''),
	website: text('website').notNull().default(''),
	steuernummer: text('steuernummer').notNull().default(''),
	ustIdnr: text('ust_idnr').notNull().default(''),
	bankName: text('bank_name').notNull().default(''),
	iban: text('iban').notNull().default(''),
	bic: text('bic').notNull().default(''),
	logoDateiId: integer('logo_datei_id'),
	/** Zusätzliche Währung für die EÜR (ISO 4217, z. B. CHF); leer = keine. */
	euerWaehrung: text('euer_waehrung').notNull().default(''),
	/** Abgeschaltete Funktionen (siehe MODULE), z. B. ["angebote", "zeiten"]. */
	deaktivierteModule: text('deaktivierte_module', { mode: 'json' }).$type<string[]>(),
	/** DATEV-Export: Berater-/Mandantennummer, Kontenrahmen, abweichende Konten (JSON). */
	datev: text('datev', { mode: 'json' }).$type<Record<string, unknown>>(),
	/** Ausgeblendete Tabellenspalten je Tabelle (siehe TABELLEN), z. B. { kunden: ["strasse"] }. */
	tabellenSpalten: text('tabellen_spalten', { mode: 'json' }).$type<Record<string, string[]>>(),
	...zeitstempel
});

export const nutzer = sqliteTable('nutzer', {
	id: id(),
	firmaId: firmaId(),
	name: text('name').notNull(),
	email: text('email').notNull().unique(),
	passwortHash: text('passwort_hash').notNull(),
	/** admin: sieht den Admin-Bereich (Anmeldungen, Sperren, Protokolle, Sicherung/Updates). */
	rolle: text('rolle', { enum: ['admin', 'nutzer'] })
		.notNull()
		.default('admin'),
	/** Zwei-Faktor-Anmeldung (TOTP, RFC 6238): Geheimnis in Base32, gesetzt erst nach Bestätigung. */
	totpGeheimnis: text('totp_geheimnis'),
	/** Während der Einrichtung: neues Geheimnis, bis ein gültiger Code bestätigt wurde. */
	totpNeu: text('totp_neu'),
	totpSeit: integer('totp_seit', { mode: 'timestamp_ms' }),
	/** Zuletzt verwendeter 30-Sekunden-Schritt – derselbe Code gilt nur einmal. */
	totpLetzterSchritt: integer('totp_letzter_schritt'),
	/** SHA-256 der noch unbenutzten Notfallcodes (JSON-Liste). */
	notfallcodes: text('notfallcodes').notNull().default('[]'),
	/** false: selbst registriert, wartet auf Freigabe im Admin-Bereich – Anmeldung nicht möglich. */
	freigegeben: integer('freigegeben', { mode: 'boolean' }).notNull().default(true),
	...zeitstempel
});

/**
 * Neue Zugänge per Aktivierungslink (eigene, leere Firma): Der Admin legt Name und E-Mail an, die
 * Person setzt über den Link selbst ihr Passwort. Token nur im Link, hier sein SHA-256.
 */
export const einladungen = sqliteTable('einladungen', {
	id: text('id').primaryKey(),
	email: text('email').notNull(),
	/** Vom Admin vorausgefüllt; die Person kann es beim Aktivieren ändern. */
	vorname: text('vorname').notNull().default(''),
	nachname: text('nachname').notNull().default(''),
	firmenname: text('firmenname').notNull().default(''),
	erstelltVon: integer('erstellt_von').references(() => nutzer.id, { onDelete: 'set null' }),
	erstelltAm: integer('erstellt_am', { mode: 'timestamp_ms' }).notNull(),
	laeuftAbAm: integer('laeuft_ab_am', { mode: 'timestamp_ms' }).notNull(),
	angenommenAm: integer('angenommen_am', { mode: 'timestamp_ms' }),
	nutzerId: integer('nutzer_id').references(() => nutzer.id, { onDelete: 'set null' })
});

/** Links zum Setzen eines neuen Passworts (vom Admin ausgelöst). Token nur im Link, hier sein SHA-256. */
export const passwortLinks = sqliteTable('passwort_links', {
	id: text('id').primaryKey(),
	nutzerId: integer('nutzer_id')
		.notNull()
		.references(() => nutzer.id, { onDelete: 'cascade' }),
	erstelltAm: integer('erstellt_am', { mode: 'timestamp_ms' }).notNull(),
	laeuftAbAm: integer('laeuft_ab_am', { mode: 'timestamp_ms' }).notNull(),
	benutztAm: integer('benutzt_am', { mode: 'timestamp_ms' })
});

/** Einstellungen der ganzen Instanz (nicht je Firma), z. B. ob freie Registrierung erlaubt ist. */
export const instanzEinstellungen = sqliteTable('instanz_einstellungen', {
	schluessel: text('schluessel').primaryKey(),
	wert: text('wert').notNull()
});

/**
 * Vertraute Geräte: Nach erfolgreichem zweiten Schritt kann ein Browser 30 Tage lang ohne Code
 * angemeldet werden (Passwort bleibt nötig) – solange er aus demselben Netz kommt. Token nur im
 * Cookie, hier sein SHA-256.
 */
export const vertrauteGeraete = sqliteTable('vertraute_geraete', {
	id: text('id').primaryKey(),
	nutzerId: integer('nutzer_id')
		.notNull()
		.references(() => nutzer.id, { onDelete: 'cascade' }),
	/** z. B. „92.209.205.0/24“ oder „2a02:8108:1a40:3e00::/64“ */
	netz: text('netz').notNull(),
	geraet: text('geraet').notNull().default(''),
	erstelltAm: integer('erstellt_am', { mode: 'timestamp_ms' }).notNull(),
	zuletztAm: integer('zuletzt_am', { mode: 'timestamp_ms' }).notNull(),
	laeuftAbAm: integer('laeuft_ab_am', { mode: 'timestamp_ms' }).notNull()
});

/**
 * Angefangene Anmeldung: Passwort stimmt, Code der Zwei-Faktor-Anmeldung steht noch aus
 * (bzw. muss erst eingerichtet werden). Token nur im Cookie, hier sein SHA-256.
 */
export const anmeldevorgaenge = sqliteTable('anmeldevorgaenge', {
	id: text('id').primaryKey(),
	nutzerId: integer('nutzer_id')
		.notNull()
		.references(() => nutzer.id, { onDelete: 'cascade' }),
	laeuftAbAm: integer('laeuft_ab_am', { mode: 'timestamp_ms' }).notNull(),
	/** Ziel nach der Anmeldung (nur interne Pfade). */
	weiter: text('weiter').notNull().default('/'),
	fehlversuche: integer('fehlversuche').notNull().default(0),
	/** Code per E-Mail (Standard ohne Authenticator-App): SHA-256 des Codes und Versandzeit. */
	emailCodeHash: text('email_code_hash'),
	emailGesendetAm: integer('email_gesendet_am', { mode: 'timestamp_ms' }),
	emailSendungen: integer('email_sendungen').notNull().default(0)
});

export const sitzungen = sqliteTable('sitzungen', {
	/** SHA-256 des Tokens – das Token selbst liegt nur im Cookie. */
	id: text('id').primaryKey(),
	nutzerId: integer('nutzer_id')
		.notNull()
		.references(() => nutzer.id, { onDelete: 'cascade' }),
	laeuftAbAm: integer('laeuft_ab_am', { mode: 'timestamp_ms' }).notNull(),
	/** Beginn der Sitzung (NULL bei Sitzungen von vor dem Admin-Bereich). */
	erstelltAm: integer('erstellt_am', { mode: 'timestamp_ms' }),
	/** Kurzbeschreibung aus dem User-Agent, z. B. „Firefox auf Android“. */
	geraet: text('geraet').notNull().default('')
});

/** Jeder Anmeldeversuch – Grundlage für Protokoll und Sperre nach Fehlversuchen. */
export const anmeldungen = sqliteTable(
	'anmeldungen',
	{
		id: id(),
		zeit: integer('zeit', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(unixepoch('subsec') * 1000)`),
		/** Eingegebene E-Mail (kleingeschrieben); bei Freigaben die freigegebene E-Mail oder leer. */
		email: text('email').notNull(),
		nutzerId: integer('nutzer_id').references(() => nutzer.id, { onDelete: 'set null' }),
		/** freigabe = Sperre im Admin-Bereich aufgehoben */
		ergebnis: text('ergebnis', {
			enum: ['ok', 'falsch', 'gesperrt', 'freigabe', 'nur_intern']
		}).notNull(),
		ip: text('ip').notNull().default(''),
		geraet: text('geraet').notNull().default('')
	},
	(t) => [index('anmeldungen_zeit').on(t.zeit)]
);

/**
 * Unerwartete Fehler der App (src/lib/server/protokoll.ts): Server, Oberfläche, Hauptprozess,
 * Updates. Liegt in der verschlüsselten Datenbank; wird nur über „Fehler melden“ (anonymisiert)
 * weitergegeben, nicht exportiert.
 */
export const fehlerprotokoll = sqliteTable('fehlerprotokoll', {
	id: id(),
	zeit: integer('zeit', { mode: 'timestamp_ms' })
		.notNull()
		.default(sql`(unixepoch('subsec') * 1000)`),
	/** server | oberflaeche | hauptprozess | aktualisierung */
	quelle: text('quelle').notNull().default('server'),
	pfad: text('pfad').notNull(),
	/** HTTP-Status bei Serverfehlern, sonst 0 */
	status: integer('status').notNull(),
	meldung: text('meldung').notNull()
});

/**
 * Sicherheits- und Mailereignisse: Testmails, versendete Anmeldecodes, Änderungen am Zugang
 * (Passwort, Authenticator-App, Notfallcodes, Admin-Trennung). Sichtbar im Admin-Bereich.
 */
export const ereignisse = sqliteTable(
	'ereignisse',
	{
		id: id(),
		zeit: integer('zeit', { mode: 'timestamp_ms' })
			.notNull()
			.default(sql`(unixepoch('subsec') * 1000)`),
		nutzerId: integer('nutzer_id').references(() => nutzer.id, { onDelete: 'set null' }),
		email: text('email').notNull().default(''),
		art: text('art').notNull(),
		ok: integer('ok', { mode: 'boolean' }).notNull().default(true),
		text: text('text').notNull().default(''),
		ip: text('ip').notNull().default('')
	},
	(t) => [index('ereignisse_zeit').on(t.zeit)]
);

/** Steuerstatus mit Gültigkeitszeitraum (Kleinunternehmer kann mitten im Jahr enden). */
export const steuerstatus = sqliteTable('steuerstatus', {
	id: id(),
	firmaId: firmaId(),
	art: text('art', { enum: ['kleinunternehmer', 'regelbesteuert'] }).notNull(),
	versteuerung: text('versteuerung', { enum: ['soll', 'ist'] }),
	gueltigAb: text('gueltig_ab').notNull(),
	gueltigBis: text('gueltig_bis')
});

// ---------------------------------------------------------------- Einstellungen

export const nummernkreise = sqliteTable(
	'nummernkreise',
	{
		id: id(),
		firmaId: firmaId(),
		dokumenttyp: text('dokumenttyp', {
			enum: ['rechnung', 'kunde', 'artikel', 'ausgabe', 'angebot']
		}).notNull(),
		praefix: text('praefix').notNull().default(''),
		trenner: text('trenner').notNull().default(''),
		datumsformat: text('datumsformat', { enum: ['keins', 'JJJJ', 'JJJJMM', 'JJ'] })
			.notNull()
			.default('keins'),
		stellen: integer('stellen').notNull().default(4),
		suffix: text('suffix').notNull().default(''),
		naechsteNr: integer('naechste_nr').notNull().default(1),
		jaehrlichZuruecksetzen: integer('jaehrlich_zuruecksetzen', { mode: 'boolean' })
			.notNull()
			.default(false),
		/** Jahr, auf das sich naechste_nr bezieht (für jährliches Zurücksetzen). */
		zaehlerJahr: integer('zaehler_jahr')
	},
	(t) => [uniqueIndex('nummernkreis_typ').on(t.firmaId, t.dokumenttyp)]
);

export const einheiten = sqliteTable('einheiten', {
	id: id(),
	firmaId: firmaId(),
	name: text('name').notNull(),
	/** UN/ECE Rec 20/21 Code für die E-Rechnung, z. B. HUR = Stunde. */
	codeUnece: text('code_unece').notNull(),
	sortierung: integer('sortierung').notNull().default(0)
});

export const auswahllisten = sqliteTable('auswahllisten', {
	id: id(),
	firmaId: firmaId(),
	typ: text('typ', {
		enum: ['anrede', 'titel', 'position', 'kundenkategorie', 'artikelkategorie', 'aktivitaet']
	}).notNull(),
	wert: text('wert').notNull(),
	sortierung: integer('sortierung').notNull().default(0)
});

export const zahlungsbedingungen = sqliteTable('zahlungsbedingungen', {
	id: id(),
	firmaId: firmaId(),
	name: text('name').notNull(),
	art: text('art', { enum: ['sofort', 'tage', 'vorkasse', 'keine'] }).notNull(),
	tage: integer('tage').notNull().default(0),
	textVorlage: text('text_vorlage').notNull().default(''),
	istStandard: integer('ist_standard', { mode: 'boolean' }).notNull().default(false)
});

export const textbausteine = sqliteTable(
	'textbausteine',
	{
		id: id(),
		firmaId: firmaId(),
		dokumenttyp: text('dokumenttyp', {
			enum: ['rechnung', 'storno', 'mahnung', 'angebot']
		}).notNull(),
		schluessel: text('schluessel', {
			enum: ['einleitung', 'schluss', 'email_betreff', 'email_text', 'hinweise']
		}).notNull(),
		text: text('text').notNull().default('')
	},
	(t) => [uniqueIndex('textbaustein_schluessel').on(t.firmaId, t.dokumenttyp, t.schluessel)]
);

/** Vorlagen-Versionen: Zeilen werden nie geändert, Änderungen erzeugen eine neue Version. */
export const vorlagen = sqliteTable(
	'vorlagen',
	{
		id: id(),
		firmaId: firmaId(),
		version: integer('version').notNull(),
		konfiguration: text('konfiguration', { mode: 'json' }).notNull(),
		erstelltAm: zeitstempel.erstelltAm
	},
	(t) => [uniqueIndex('vorlage_version').on(t.firmaId, t.version)]
);

// ---------------------------------------------------------------- Kunden & Artikel

export const kunden = sqliteTable(
	'kunden',
	{
		id: id(),
		firmaId: firmaId(),
		nummer: text('nummer').notNull(),
		typ: text('typ', { enum: ['firma', 'privat'] }).notNull(),
		firmenname: text('firmenname').notNull().default(''),
		namenszusatz: text('namenszusatz').notNull().default(''),
		anrede: text('anrede').notNull().default(''),
		titel: text('titel').notNull().default(''),
		vorname: text('vorname').notNull().default(''),
		nachname: text('nachname').notNull().default(''),
		strasse: text('strasse').notNull().default(''),
		plz: text('plz').notNull().default(''),
		ort: text('ort').notNull().default(''),
		land: text('land').notNull().default('DE'),
		email: text('email').notNull().default(''),
		website: text('website').notNull().default(''),
		telefon: text('telefon').notNull().default(''),
		telefon2: text('telefon2').notNull().default(''),
		mobil: text('mobil').notNull().default(''),
		fax: text('fax').notNull().default(''),
		ustIdnr: text('ust_idnr').notNull().default(''),
		leitwegId: text('leitweg_id').notNull().default(''),
		kategorieId: integer('kategorie_id').references(() => auswahllisten.id),
		zahlungsbedingungId: integer('zahlungsbedingung_id').references(() => zahlungsbedingungen.id),
		rabattHundertstel: integer('rabatt_hundertstel').notNull().default(0),
		anmerkung: text('anmerkung').notNull().default(''),
		anmerkungAnzeigen: integer('anmerkung_anzeigen', { mode: 'boolean' }).notNull().default(false),
		archiviertAm: integer('archiviert_am', { mode: 'timestamp_ms' }),
		...zeitstempel
	},
	(t) => [uniqueIndex('kunde_nummer').on(t.firmaId, t.nummer)]
);

export const ansprechpartner = sqliteTable('ansprechpartner', {
	id: id(),
	kundeId: integer('kunde_id')
		.notNull()
		.references(() => kunden.id, { onDelete: 'cascade' }),
	anrede: text('anrede').notNull().default(''),
	titel: text('titel').notNull().default(''),
	vorname: text('vorname').notNull().default(''),
	nachname: text('nachname').notNull().default(''),
	position: text('position').notNull().default(''),
	email: text('email').notNull().default(''),
	telefon: text('telefon').notNull().default(''),
	mobil: text('mobil').notNull().default('')
});

export const artikel = sqliteTable(
	'artikel',
	{
		id: id(),
		firmaId: firmaId(),
		nummer: text('nummer').notNull(),
		bezeichnung: text('bezeichnung').notNull(),
		beschreibung: text('beschreibung').notNull().default(''),
		preisNettoCent: integer('preis_netto_cent').notNull().default(0),
		steuersatzHundertstel: integer('steuersatz_hundertstel').notNull().default(1900),
		einheitId: integer('einheit_id').references(() => einheiten.id),
		kategorieId: integer('kategorie_id').references(() => auswahllisten.id),
		anmerkung: text('anmerkung').notNull().default(''),
		anmerkungAnzeigen: integer('anmerkung_anzeigen', { mode: 'boolean' }).notNull().default(false),
		archiviertAm: integer('archiviert_am', { mode: 'timestamp_ms' }),
		...zeitstempel
	},
	(t) => [uniqueIndex('artikel_nummer').on(t.firmaId, t.nummer)]
);

// ---------------------------------------------------------------- Rechnungen

export const rechnungen = sqliteTable(
	'rechnungen',
	{
		id: id(),
		firmaId: firmaId(),
		typ: text('typ', { enum: ['rechnung', 'storno'] })
			.notNull()
			.default('rechnung'),
		status: text('status', { enum: ['entwurf', 'offen', 'bezahlt', 'storniert'] })
			.notNull()
			.default('entwurf'),
		/** Erst beim Abschließen vergeben. */
		nummer: text('nummer'),
		kundeId: integer('kunde_id').references(() => kunden.id),
		rechnungsdatum: text('rechnungsdatum').notNull(),
		leistungVon: text('leistung_von'),
		leistungBis: text('leistung_bis'),
		faelligAm: text('faellig_am'),
		zahlungsbedingungId: integer('zahlungsbedingung_id').references(() => zahlungsbedingungen.id),
		zahlungsbedingungText: text('zahlungsbedingung_text').notNull().default(''),
		titel: text('titel').notNull().default('Rechnung'),
		einleitung: text('einleitung').notNull().default(''),
		schlusstext: text('schlusstext').notNull().default(''),
		/** Werte der Info-Felder aus der Vorlage: { [bezeichnung]: wert } */
		infofelder: text('infofelder', { mode: 'json' }).$type<Record<string, string>>(),
		summeNettoCent: integer('summe_netto_cent').notNull().default(0),
		summeSteuerCent: integer('summe_steuer_cent').notNull().default(0),
		summeBruttoCent: integer('summe_brutto_cent').notNull().default(0),
		// --- Schnappschuss beim Abschließen
		firmaSnapshot: text('firma_snapshot', { mode: 'json' }),
		kundeSnapshot: text('kunde_snapshot', { mode: 'json' }),
		steuerstatusSnapshot: text('steuerstatus_snapshot', { mode: 'json' }),
		vorlageId: integer('vorlage_id').references(() => vorlagen.id),
		abgeschlossenAm: integer('abgeschlossen_am', { mode: 'timestamp_ms' }),
		/** Kennung des Abschlussvorgangs: Eine Wiederholung mit derselben Kennung liefert dasselbe Ergebnis. */
		abschlussVorgang: text('abschluss_vorgang'),
		/** Erster Abruf von PDF oder XML – danach keine Rücknahme mehr, nur noch Storno. */
		ausgegebenAm: integer('ausgegeben_am', { mode: 'timestamp_ms' }),
		// --- PDF: erst beim ersten Herunterladen erzeugt, danach eingefroren
		pdfDateiId: integer('pdf_datei_id'),
		// --- Storno / Import
		stornoZuId: integer('storno_zu_id'),
		/** Interner Grund (wird nicht gedruckt). */
		stornogrund: text('stornogrund').notNull().default(''),
		quelle: text('quelle', { enum: ['neu', 'import'] })
			.notNull()
			.default('neu'),
		originalPdfDateiId: integer('original_pdf_datei_id'),
		/** Als E-Rechnung ausstellen (XRechnung-XML, zusätzlich im PDF eingebettet). */
		eRechnung: integer('e_rechnung', { mode: 'boolean' }).notNull().default(false),
		/** Beim Abschließen erzeugtes, danach unveränderliches XRechnung-XML. */
		xmlDateiId: integer('xml_datei_id'),
		...zeitstempel
	},
	(t) => [
		uniqueIndex('rechnung_nummer').on(t.firmaId, t.nummer),
		index('rechnung_status').on(t.firmaId, t.status)
	]
);

export const positionen = sqliteTable('positionen', {
	id: id(),
	rechnungId: integer('rechnung_id')
		.notNull()
		.references(() => rechnungen.id, { onDelete: 'cascade' }),
	pos: integer('pos').notNull(),
	/** Nur Herkunft – die Daten selbst sind kopiert. */
	artikelId: integer('artikel_id').references(() => artikel.id),
	artikelnummer: text('artikelnummer').notNull().default(''),
	bezeichnung: text('bezeichnung').notNull(),
	beschreibung: text('beschreibung').notNull().default(''),
	mengeZehntausendstel: integer('menge_zehntausendstel').notNull().default(10000),
	einheitName: text('einheit_name').notNull().default(''),
	einheitCode: text('einheit_code').notNull().default('H87'),
	einzelpreisCent: integer('einzelpreis_cent').notNull().default(0),
	rabattHundertstel: integer('rabatt_hundertstel').notNull().default(0),
	steuersatzHundertstel: integer('steuersatz_hundertstel').notNull().default(0),
	/** EN 16931 Steuerkategorie: E = steuerbefreit (u. a. Kleinunternehmer), S = Standard. */
	steuerkategorie: text('steuerkategorie').notNull().default('E'),
	gesamtNettoCent: integer('gesamt_netto_cent').notNull().default(0)
});

export const zahlungen = sqliteTable(
	'zahlungen',
	{
		id: id(),
		rechnungId: integer('rechnung_id')
			.notNull()
			.references(() => rechnungen.id),
		datum: text('datum').notNull(),
		betragCent: integer('betrag_cent').notNull(),
		notiz: text('notiz').notNull().default(''),
		/** Kennung des Formulars: ein doppelt gesendetes bucht nur einmal (NULL bei Importen) */
		vorgang: text('vorgang'),
		erstelltAm: zeitstempel.erstelltAm
	},
	(t) => [uniqueIndex('zahlung_vorgang').on(t.vorgang)]
);

// ---------------------------------------------------------------- Ausgaben, Dateien, Aktivitäten

export const ausgaben = sqliteTable(
	'ausgaben',
	{
		id: id(),
		firmaId: firmaId(),
		/** Beleg-Nr. (eigener Nummernkreis, z. B. 001). */
		nummer: text('nummer').notNull(),
		/** Zahlungsempfänger; bei Importen ggf. leer. */
		empfaenger: text('empfaenger').notNull(),
		beschreibung: text('beschreibung').notNull().default(''),
		belegdatum: text('belegdatum').notNull(),
		/** NULL = noch nicht bezahlt. Maßgeblich für die EÜR. */
		zahlungsdatum: text('zahlungsdatum'),
		betragNettoCent: integer('betrag_netto_cent').notNull(),
		steuersatzHundertstel: integer('steuersatz_hundertstel').notNull().default(1900),
		betragBruttoCent: integer('betrag_brutto_cent').notNull(),
		kategorieId: integer('kategorie_id').references(() => auswahllisten.id),
		/** Art der Ausgabe für den DATEV-Export (Schlüssel aus AUSGABEN_KATEGORIEN, NULL = sonstige). */
		kategorie: text('kategorie'),
		/** Freitext, z. B. Zahlungsart („N26“, „Kreditkarte“). */
		bemerkung: text('bemerkung').notNull().default(''),
		quelle: text('quelle', { enum: ['neu', 'import'] })
			.notNull()
			.default('neu'),
		...zeitstempel
	},
	(t) => [uniqueIndex('ausgabe_nummer').on(t.firmaId, t.nummer)]
);

/**
 * Anlagegüter mit Abschreibung (AfA). Für Kleinunternehmer sind die Anschaffungskosten
 * der Bruttobetrag, da kein Vorsteuerabzug möglich ist (§ 9b EStG).
 */
export const anlagen = sqliteTable('anlagen', {
	id: id(),
	firmaId: firmaId(),
	bezeichnung: text('bezeichnung').notNull(),
	/** Lieferung/Anschaffung – ab diesem Monat wird abgeschrieben. */
	anschaffungsdatum: text('anschaffungsdatum').notNull(),
	/** Für die Cash-Flow-Rechnung; NULL = am Anschaffungsdatum bezahlt. */
	zahlungsdatum: text('zahlungsdatum'),
	betragBruttoCent: integer('betrag_brutto_cent').notNull(),
	steuersatzHundertstel: integer('steuersatz_hundertstel').notNull().default(1900),
	betragNettoCent: integer('betrag_netto_cent').notNull(),
	/** Abschreibungsbasis: brutto (Kleinunternehmer) oder netto (Vorsteuerabzug). */
	anschaffungskostenCent: integer('anschaffungskosten_cent').notNull(),
	vorsteuerAbziehbar: integer('vorsteuer_abziehbar', { mode: 'boolean' }).notNull().default(false),
	methode: text('methode', {
		enum: ['linear', 'gwg', 'sammelposten', 'digital', 'sofort']
	}).notNull(),
	/** Nutzungsdauer in Jahren (nur linear). */
	nutzungsdauerJahre: integer('nutzungsdauer_jahre').notNull().default(1),
	bemerkung: text('bemerkung').notNull().default(''),
	...zeitstempel
});

/** Privateinlagen/-entnahmen, Darlehen und Tilgungen – für die Cash-Flow-Rechnung. */
export const finanzierungen = sqliteTable('finanzierungen', {
	id: id(),
	firmaId: firmaId(),
	datum: text('datum').notNull(),
	art: text('art', {
		enum: ['einlage', 'entnahme', 'darlehen', 'tilgung']
	}).notNull(),
	/** Immer positiv; das Vorzeichen ergibt sich aus der Art. */
	betragCent: integer('betrag_cent').notNull(),
	beschreibung: text('beschreibung').notNull().default(''),
	quelle: text('quelle', { enum: ['neu', 'import'] })
		.notNull()
		.default('neu'),
	...zeitstempel
});

/** Jahresmittelkurs: 1 EUR = kurs / 10^8 Einheiten der Fremdwährung. */
export const wechselkurse = sqliteTable(
	'wechselkurse',
	{
		id: id(),
		firmaId: firmaId(),
		waehrung: text('waehrung').notNull(),
		jahr: integer('jahr').notNull(),
		kursE8: integer('kurs_e8').notNull(),
		quelle: text('quelle').notNull().default('')
	},
	(t) => [uniqueIndex('wechselkurs_jahr').on(t.firmaId, t.waehrung, t.jahr)]
);

export const dateien = sqliteTable('dateien', {
	id: id(),
	firmaId: firmaId(),
	besitzerTyp: text('besitzer_typ', {
		enum: ['rechnung', 'ausgabe', 'anlage', 'finanzierung', 'firma', 'kunde']
	}).notNull(),
	besitzerId: integer('besitzer_id').notNull(),
	art: text('art', {
		enum: [
			'beleg',
			'rechnung_pdf',
			'original_pdf',
			'storno_pdf',
			'erechnung_xml',
			'logo',
			'unterschrift'
		]
	}).notNull(),
	/** Pfad relativ zum Datenverzeichnis. */
	pfad: text('pfad').notNull(),
	mime: text('mime').notNull(),
	groesse: integer('groesse').notNull(),
	sha256: text('sha256').notNull(),
	originalName: text('original_name').notNull().default(''),
	erstelltAm: zeitstempel.erstelltAm
});

export const aktivitaeten = sqliteTable(
	'aktivitaeten',
	{
		id: id(),
		firmaId: firmaId(),
		bezugTyp: text('bezug_typ', {
			enum: ['rechnung', 'kunde', 'artikel', 'ausgabe', 'anlage', 'finanzierung']
		}).notNull(),
		bezugId: integer('bezug_id').notNull(),
		typ: text('typ').notNull().default('system'),
		text: text('text').notNull(),
		nutzerId: integer('nutzer_id').references(() => nutzer.id),
		erstelltAm: zeitstempel.erstelltAm
	},
	(t) => [index('aktivitaet_bezug').on(t.bezugTyp, t.bezugId)]
);

/** Eingaben der jährlichen Steuerschätzung (weitere Einkünfte, Abzüge, Optionen) als JSON. */
export const steuerschaetzungen = sqliteTable(
	'steuerschaetzungen',
	{
		id: id(),
		firmaId: firmaId(),
		jahr: integer('jahr').notNull(),
		werte: text('werte', { mode: 'json' }).notNull(),
		geaendertAm: zeitstempel.geaendertAm
	},
	(t) => [uniqueIndex('steuerschaetzung_jahr').on(t.firmaId, t.jahr)]
);

// ---------------------------------------------------------------- Notizen, Vereinbarungen, To-dos

/** Notizverlauf je Kunde. „datum“ = Tag der Notiz bzw. Vereinbarung (änderbar), nicht der Erfassung. */
export const notizen = sqliteTable(
	'notizen',
	{
		id: id(),
		firmaId: firmaId(),
		kundeId: integer('kunde_id').references(() => kunden.id, { onDelete: 'cascade' }),
		datum: text('datum').notNull(),
		text: text('text').notNull(),
		quelle: text('quelle', { enum: ['neu', 'import'] })
			.notNull()
			.default('neu'),
		...zeitstempel
	},
	(t) => [index('notiz_kunde').on(t.kundeId, t.datum)]
);

/**
 * Vereinbarungen zu Abrechnung und Konditionen mit Gültigkeitszeitraum. Eine neue Vereinbarung
 * ab Datum X löst die vorherige ab; der Verlauf bleibt erhalten.
 */
export const vereinbarungen = sqliteTable('vereinbarungen', {
	id: id(),
	firmaId: firmaId(),
	kundeId: integer('kunde_id')
		.notNull()
		.references(() => kunden.id, { onDelete: 'cascade' }),
	gueltigAb: text('gueltig_ab').notNull(),
	gueltigBis: text('gueltig_bis'),
	stundensatzCent: integer('stundensatz_cent'),
	/** Rechnung geht an diesen Kontakt (z. B. Kollegin); NULL = an den Kunden selbst. */
	rechnungsempfaengerId: integer('rechnungsempfaenger_id').references(() => kunden.id),
	rhythmus: text('rhythmus', {
		enum: ['monatlich', 'quartalsweise', 'halbjaehrlich', 'jaehrlich', 'einmalig', 'nach_absprache']
	})
		.notNull()
		.default('monatlich'),
	umfang: text('umfang').notNull().default(''),
	notiz: text('notiz').notNull().default(''),
	/** Bis zu diesem Periodenende wurden Abrechnungs-To-dos erzeugt (verhindert Neuerzeugung). */
	todosErzeugtBis: text('todos_erzeugt_bis'),
	/** Zeitkontingent je Abrechnungszeitraum in Minuten (NULL = keins). */
	kontingentMinuten: integer('kontingent_minuten'),
	/** false = nicht gewerblich (Minijob, privat): keine Rechnungen, nicht in der EÜR. */
	gewerblich: integer('gewerblich', { mode: 'boolean' }).notNull().default(true),
	...zeitstempel
});

export const todos = sqliteTable(
	'todos',
	{
		id: id(),
		firmaId: firmaId(),
		kundeId: integer('kunde_id').references(() => kunden.id, { onDelete: 'set null' }),
		titel: text('titel').notNull(),
		beschreibung: text('beschreibung').notNull().default(''),
		faelligAm: text('faellig_am'),
		status: text('status', { enum: ['offen', 'in_arbeit', 'erledigt'] })
			.notNull()
			.default('offen'),
		erledigtAm: integer('erledigt_am', { mode: 'timestamp_ms' }),
		/** Reihenfolge innerhalb einer Kanban-Spalte. */
		sortierung: integer('sortierung').notNull().default(0),
		/** Automatisch aus einer Vereinbarung erzeugt: Abrechnung für den Zeitraum bis periodeBis. */
		vereinbarungId: integer('vereinbarung_id').references(() => vereinbarungen.id, {
			onDelete: 'set null'
		}),
		periodeVon: text('periode_von'),
		periodeBis: text('periode_bis'),
		rechnungId: integer('rechnung_id').references(() => rechnungen.id, { onDelete: 'set null' }),
		/** Verknüpfte Notiz (z. B. beim Anlegen der Notiz mit erfasst). */
		notizId: integer('notiz_id').references(() => notizen.id, { onDelete: 'set null' }),
		/** Optionale Kartenfarbe (Schlüssel aus TODO_FARBEN); leer = Standard. */
		farbe: text('farbe'),
		quelle: text('quelle', { enum: ['neu', 'abrechnung', 'import'] })
			.notNull()
			.default('neu'),
		...zeitstempel
	},
	(t) => [
		index('todo_status').on(t.firmaId, t.status),
		uniqueIndex('todo_abrechnung').on(t.vereinbarungId, t.periodeBis)
	]
);

/**
 * Zeiterfassung (wie bisher in der Excel-Tabelle): Datum, Kunde, wofür, Zeit und abgerechnete
 * Zeit. Ohne abgerechnete Zeit zählt die erfasste Zeit.
 */
export const zeiten = sqliteTable(
	'zeiten',
	{
		id: id(),
		firmaId: firmaId(),
		kundeId: integer('kunde_id').references(() => kunden.id, { onDelete: 'set null' }),
		datum: text('datum').notNull(),
		beschreibung: text('beschreibung').notNull().default(''),
		minuten: integer('minuten').notNull(),
		abgerechnetMinuten: integer('abgerechnet_minuten'),
		todoId: integer('todo_id').references(() => todos.id, { onDelete: 'set null' }),
		quelle: text('quelle', { enum: ['neu', 'import'] })
			.notNull()
			.default('neu'),
		...zeitstempel
	},
	(t) => [index('zeit_kunde_datum').on(t.firmaId, t.kundeId, t.datum)]
);

/**
 * Benachrichtigungen (Glocke): z. B. überfällige Rechnungen oder To-dos. `schluessel` verhindert
 * Doppelte – bei Wiederholung enthält er den Tag bzw. die Woche.
 */
export const benachrichtigungen = sqliteTable(
	'benachrichtigungen',
	{
		id: id(),
		firmaId: firmaId(),
		art: text('art', {
			enum: ['rechnung_ueberfaellig', 'todo_ueberfaellig', 'todo_faellig', 'test', 'sicherheit']
		}).notNull(),
		schluessel: text('schluessel').notNull(),
		titel: text('titel').notNull(),
		text: text('text').notNull().default(''),
		url: text('url').notNull().default('/'),
		gelesenAm: integer('gelesen_am', { mode: 'timestamp_ms' }),
		...zeitstempel
	},
	(t) => [uniqueIndex('benachrichtigung_schluessel').on(t.firmaId, t.schluessel)]
);

export const benachrichtigungEinstellungen = sqliteTable('benachrichtigung_einstellungen', {
	firmaId: integer('firma_id')
		.primaryKey()
		.references(() => firmen.id),
	aktiv: integer('aktiv', { mode: 'boolean' }).notNull().default(true),
	rechnungen: integer('rechnungen', { mode: 'boolean' }).notNull().default(true),
	todos: integer('todos', { mode: 'boolean' }).notNull().default(true),
	/** einmal = pro Eintrag einmal; taeglich/woechentlich = erneut, solange überfällig. */
	wiederholung: text('wiederholung', { enum: ['einmal', 'taeglich', 'woechentlich'] })
		.notNull()
		.default('einmal'),
	geaendertAm: integer('geaendert_am', { mode: 'timestamp_ms' })
		.notNull()
		.default(sql`(unixepoch('subsec') * 1000)`)
});

/** Web-Push-Abonnements je Gerät/Browser (nicht im Export: gehören zum Gerät und Schlüssel). */
export const pushAbos = sqliteTable('push_abos', {
	id: id(),
	firmaId: firmaId(),
	endpoint: text('endpoint').notNull().unique(),
	p256dh: text('p256dh').notNull(),
	auth: text('auth').notNull(),
	geraet: text('geraet').notNull().default(''),
	...zeitstempel
});

/**
 * Angebote: eigener Bestand (nie in EÜR, Kleinunternehmergrenze oder Zahlungen). Aufbau wie
 * Rechnungen; zusätzlich Gültigkeit, Anrede, Zahlungshinweis und die Annahme mit Rechnung.
 */
export const angebote = sqliteTable(
	'angebote',
	{
		id: id(),
		firmaId: firmaId(),
		/** entwurf → offen (Nummer vergeben) → angenommen | abgelehnt; „abgelaufen“ wird berechnet. */
		status: text('status', { enum: ['entwurf', 'offen', 'angenommen', 'abgelehnt'] })
			.notNull()
			.default('entwurf'),
		nummer: text('nummer'),
		kundeId: integer('kunde_id').references(() => kunden.id),
		angebotsdatum: text('angebotsdatum').notNull(),
		gueltigBis: text('gueltig_bis'),
		titel: text('titel').notNull().default('Angebot'),
		anrede: text('anrede').notNull().default(''),
		einleitung: text('einleitung').notNull().default(''),
		/** z. B. „Zahlbar innerhalb von 14 Tagen nach Erhalt der Rechnung.“ */
		zahlungstext: text('zahlungstext').notNull().default(''),
		schlusstext: text('schlusstext').notNull().default(''),
		summeNettoCent: integer('summe_netto_cent').notNull().default(0),
		summeSteuerCent: integer('summe_steuer_cent').notNull().default(0),
		summeBruttoCent: integer('summe_brutto_cent').notNull().default(0),
		firmaSnapshot: text('firma_snapshot', { mode: 'json' }),
		kundeSnapshot: text('kunde_snapshot', { mode: 'json' }),
		steuerstatusSnapshot: text('steuerstatus_snapshot', { mode: 'json' }),
		vorlageId: integer('vorlage_id').references(() => vorlagen.id),
		abgeschlossenAm: integer('abgeschlossen_am', { mode: 'timestamp_ms' }),
		angenommenAm: text('angenommen_am'),
		abgelehntAm: text('abgelehnt_am'),
		/** Rechnung zum angenommenen Angebot. */
		rechnungId: integer('rechnung_id').references(() => rechnungen.id, { onDelete: 'set null' }),
		/** Interne Notiz (wird nicht gedruckt), z. B. Grund der Ablehnung. */
		notiz: text('notiz').notNull().default(''),
		...zeitstempel
	},
	(t) => [
		uniqueIndex('angebot_nummer').on(t.firmaId, t.nummer),
		index('angebot_status').on(t.firmaId, t.status)
	]
);

export const angebotPositionen = sqliteTable('angebot_positionen', {
	id: id(),
	angebotId: integer('angebot_id')
		.notNull()
		.references(() => angebote.id, { onDelete: 'cascade' }),
	pos: integer('pos').notNull(),
	artikelId: integer('artikel_id').references(() => artikel.id),
	artikelnummer: text('artikelnummer').notNull().default(''),
	bezeichnung: text('bezeichnung').notNull(),
	beschreibung: text('beschreibung').notNull().default(''),
	mengeZehntausendstel: integer('menge_zehntausendstel').notNull().default(10000),
	einheitName: text('einheit_name').notNull().default(''),
	einheitCode: text('einheit_code').notNull().default('H87'),
	einzelpreisCent: integer('einzelpreis_cent').notNull().default(0),
	rabattHundertstel: integer('rabatt_hundertstel').notNull().default(0),
	steuersatzHundertstel: integer('steuersatz_hundertstel').notNull().default(0),
	steuerkategorie: text('steuerkategorie').notNull().default('E'),
	gesamtNettoCent: integer('gesamt_netto_cent').notNull().default(0)
});

// ---------------------------------------------------------------- Datensicherung (ADR 0003, S4)

/**
 * Einstellungen der Sicherung (eine Zeile, id = 1): restic-Passwort aller Ziele, Bestätigung des
 * Notfallblatts. Liegt in der verschlüsselten Datenbank; nicht im Vollexport (Zugangsdaten).
 */
export const sicherungEinstellungen = sqliteTable('sicherung_einstellungen', {
	id: integer('id').primaryKey(),
	/** Passwort der restic-Archive (zufällig, steht auf dem Notfallblatt) */
	passwort: text('passwort').notNull(),
	/** Wann das Notfallblatt (in dieser Fassung) als ausgedruckt bestätigt wurde */
	notfallblattBestaetigtAm: integer('notfallblatt_bestaetigt_am', { mode: 'timestamp_ms' }),
	/** Fassung (Hash von Passwort und Schlüssel), die bestätigt wurde – ändert sich eins, neu drucken */
	notfallblattFassung: text('notfallblatt_fassung'),
	...zeitstempel
});

/** Sicherungsziele: Ordner, S3-kompatibel, SFTP. Zugangsdaten als JSON (verschlüsselte DB). */
export const sicherungsZiele = sqliteTable('sicherung_ziele', {
	id: id(),
	art: text('art', { enum: ['ordner', 's3', 'sftp'] }).notNull(),
	/** Anzeigename, z. B. „Externe Platte“ */
	name: text('name').notNull(),
	/** Ordnerpfad, s3:https://… bzw. sftp:nutzer@host:/pfad (restic-Schreibweise) */
	adresse: text('adresse').notNull(),
	/** { schluesselId, geheim } (S3) bzw. { privat, oeffentlich } (SFTP) */
	zugang: text('zugang', { mode: 'json' }).$type<Record<string, string>>(),
	aktiv: integer('aktiv', { mode: 'boolean' }).notNull().default(true),
	letzteSicherungAm: integer('letzte_sicherung_am', { mode: 'timestamp_ms' }),
	/** Letzte bestandene Probe */
	letzteProbeAm: integer('letzte_probe_am', { mode: 'timestamp_ms' }),
	/** Letzter Probeversuch, auch fehlgeschlagen (Wartezeit und Reihenfolge der Ziele) */
	letzterProbeVersuchAm: integer('letzter_probe_versuch_am', { mode: 'timestamp_ms' }),
	/** Meldung der letzten Probe, wenn sie fehlschlug */
	probeFehler: text('probe_fehler'),
	/** Alte Stände zuletzt entfernt (forget --prune, höchstens wöchentlich) */
	letztesAufraeumenAm: integer('letztes_aufraeumen_am', { mode: 'timestamp_ms' }),
	letzterFehler: text('letzter_fehler'),
	...zeitstempel
});

/** Verlauf der Sicherungen und Proben (die letzten 200), für Ampel und Anzeige. */
export const sicherungsLaeufe = sqliteTable(
	'sicherung_laeufe',
	{
		id: id(),
		art: text('art', { enum: ['sicherung', 'probe'] }).notNull(),
		zielId: integer('ziel_id').references(() => sicherungsZiele.id, { onDelete: 'cascade' }),
		/** Kennung der Generation (Datenstand + Export gehören zusammen) */
		generation: text('generation'),
		beginn: integer('beginn', { mode: 'timestamp_ms' }).notNull(),
		ende: integer('ende', { mode: 'timestamp_ms' }),
		ok: integer('ok', { mode: 'boolean' }).notNull().default(false),
		meldung: text('meldung').notNull().default('')
	},
	(t) => [index('sicherung_lauf_ziel').on(t.zielId, t.beginn)]
);
