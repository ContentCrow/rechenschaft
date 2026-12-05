CREATE TABLE `aktivitaeten` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`bezug_typ` text NOT NULL,
	`bezug_id` integer NOT NULL,
	`typ` text DEFAULT 'system' NOT NULL,
	`text` text NOT NULL,
	`nutzer_id` integer,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`nutzer_id`) REFERENCES `nutzer`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `aktivitaet_bezug` ON `aktivitaeten` (`bezug_typ`,`bezug_id`);--> statement-breakpoint
CREATE TABLE `ansprechpartner` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kunde_id` integer NOT NULL,
	`anrede` text DEFAULT '' NOT NULL,
	`titel` text DEFAULT '' NOT NULL,
	`vorname` text DEFAULT '' NOT NULL,
	`nachname` text DEFAULT '' NOT NULL,
	`position` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`telefon` text DEFAULT '' NOT NULL,
	`mobil` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`kunde_id`) REFERENCES `kunden`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `artikel` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`nummer` text NOT NULL,
	`bezeichnung` text NOT NULL,
	`beschreibung` text DEFAULT '' NOT NULL,
	`preis_netto_cent` integer DEFAULT 0 NOT NULL,
	`steuersatz_hundertstel` integer DEFAULT 1900 NOT NULL,
	`einheit_id` integer,
	`kategorie_id` integer,
	`anmerkung` text DEFAULT '' NOT NULL,
	`anmerkung_anzeigen` integer DEFAULT false NOT NULL,
	`archiviert_am` integer,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`einheit_id`) REFERENCES `einheiten`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`kategorie_id`) REFERENCES `auswahllisten`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `artikel_nummer` ON `artikel` (`firma_id`,`nummer`);--> statement-breakpoint
CREATE TABLE `ausgaben` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`empfaenger` text NOT NULL,
	`beschreibung` text DEFAULT '' NOT NULL,
	`belegdatum` text NOT NULL,
	`zahlungsdatum` text,
	`betrag_netto_cent` integer NOT NULL,
	`steuersatz_hundertstel` integer DEFAULT 1900 NOT NULL,
	`betrag_brutto_cent` integer NOT NULL,
	`kategorie_id` integer,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`kategorie_id`) REFERENCES `auswahllisten`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `auswahllisten` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`typ` text NOT NULL,
	`wert` text NOT NULL,
	`sortierung` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `dateien` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`besitzer_typ` text NOT NULL,
	`besitzer_id` integer NOT NULL,
	`art` text NOT NULL,
	`pfad` text NOT NULL,
	`mime` text NOT NULL,
	`groesse` integer NOT NULL,
	`sha256` text NOT NULL,
	`original_name` text DEFAULT '' NOT NULL,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `einheiten` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`name` text NOT NULL,
	`code_unece` text NOT NULL,
	`sortierung` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `firmen` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`inhaber_vorname` text DEFAULT '' NOT NULL,
	`inhaber_nachname` text DEFAULT '' NOT NULL,
	`strasse` text DEFAULT '' NOT NULL,
	`plz` text DEFAULT '' NOT NULL,
	`ort` text DEFAULT '' NOT NULL,
	`land` text DEFAULT 'DE' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`telefon` text DEFAULT '' NOT NULL,
	`website` text DEFAULT '' NOT NULL,
	`steuernummer` text DEFAULT '' NOT NULL,
	`ust_idnr` text DEFAULT '' NOT NULL,
	`bank_name` text DEFAULT '' NOT NULL,
	`iban` text DEFAULT '' NOT NULL,
	`bic` text DEFAULT '' NOT NULL,
	`logo_datei_id` integer,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `kunden` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`nummer` text NOT NULL,
	`typ` text NOT NULL,
	`firmenname` text DEFAULT '' NOT NULL,
	`namenszusatz` text DEFAULT '' NOT NULL,
	`anrede` text DEFAULT '' NOT NULL,
	`titel` text DEFAULT '' NOT NULL,
	`vorname` text DEFAULT '' NOT NULL,
	`nachname` text DEFAULT '' NOT NULL,
	`strasse` text DEFAULT '' NOT NULL,
	`plz` text DEFAULT '' NOT NULL,
	`ort` text DEFAULT '' NOT NULL,
	`land` text DEFAULT 'DE' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`website` text DEFAULT '' NOT NULL,
	`telefon` text DEFAULT '' NOT NULL,
	`telefon2` text DEFAULT '' NOT NULL,
	`mobil` text DEFAULT '' NOT NULL,
	`fax` text DEFAULT '' NOT NULL,
	`ust_idnr` text DEFAULT '' NOT NULL,
	`leitweg_id` text DEFAULT '' NOT NULL,
	`kategorie_id` integer,
	`zahlungsbedingung_id` integer,
	`rabatt_hundertstel` integer DEFAULT 0 NOT NULL,
	`anmerkung` text DEFAULT '' NOT NULL,
	`anmerkung_anzeigen` integer DEFAULT false NOT NULL,
	`archiviert_am` integer,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`kategorie_id`) REFERENCES `auswahllisten`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`zahlungsbedingung_id`) REFERENCES `zahlungsbedingungen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `kunde_nummer` ON `kunden` (`firma_id`,`nummer`);--> statement-breakpoint
CREATE TABLE `nummernkreise` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`dokumenttyp` text NOT NULL,
	`praefix` text DEFAULT '' NOT NULL,
	`trenner` text DEFAULT '' NOT NULL,
	`datumsformat` text DEFAULT 'keins' NOT NULL,
	`stellen` integer DEFAULT 4 NOT NULL,
	`suffix` text DEFAULT '' NOT NULL,
	`naechste_nr` integer DEFAULT 1 NOT NULL,
	`jaehrlich_zuruecksetzen` integer DEFAULT false NOT NULL,
	`zaehler_jahr` integer,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `nummernkreis_typ` ON `nummernkreise` (`firma_id`,`dokumenttyp`);--> statement-breakpoint
CREATE TABLE `nutzer` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`passwort_hash` text NOT NULL,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `nutzer_email_unique` ON `nutzer` (`email`);--> statement-breakpoint
CREATE TABLE `positionen` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`rechnung_id` integer NOT NULL,
	`pos` integer NOT NULL,
	`artikel_id` integer,
	`artikelnummer` text DEFAULT '' NOT NULL,
	`bezeichnung` text NOT NULL,
	`beschreibung` text DEFAULT '' NOT NULL,
	`menge_zehntausendstel` integer DEFAULT 10000 NOT NULL,
	`einheit_name` text DEFAULT '' NOT NULL,
	`einheit_code` text DEFAULT 'H87' NOT NULL,
	`einzelpreis_cent` integer DEFAULT 0 NOT NULL,
	`rabatt_hundertstel` integer DEFAULT 0 NOT NULL,
	`steuersatz_hundertstel` integer DEFAULT 0 NOT NULL,
	`steuerkategorie` text DEFAULT 'E' NOT NULL,
	`gesamt_netto_cent` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`rechnung_id`) REFERENCES `rechnungen`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`artikel_id`) REFERENCES `artikel`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `rechnungen` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`typ` text DEFAULT 'rechnung' NOT NULL,
	`status` text DEFAULT 'entwurf' NOT NULL,
	`nummer` text,
	`kunde_id` integer,
	`rechnungsdatum` text NOT NULL,
	`leistung_von` text,
	`leistung_bis` text,
	`faellig_am` text,
	`zahlungsbedingung_id` integer,
	`zahlungsbedingung_text` text DEFAULT '' NOT NULL,
	`titel` text DEFAULT 'Rechnung' NOT NULL,
	`einleitung` text DEFAULT '' NOT NULL,
	`schlusstext` text DEFAULT '' NOT NULL,
	`infofelder` text,
	`summe_netto_cent` integer DEFAULT 0 NOT NULL,
	`summe_steuer_cent` integer DEFAULT 0 NOT NULL,
	`summe_brutto_cent` integer DEFAULT 0 NOT NULL,
	`firma_snapshot` text,
	`kunde_snapshot` text,
	`steuerstatus_snapshot` text,
	`vorlage_id` integer,
	`abgeschlossen_am` integer,
	`pdf_datei_id` integer,
	`storno_zu_id` integer,
	`quelle` text DEFAULT 'neu' NOT NULL,
	`original_pdf_datei_id` integer,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`kunde_id`) REFERENCES `kunden`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`zahlungsbedingung_id`) REFERENCES `zahlungsbedingungen`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vorlage_id`) REFERENCES `vorlagen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rechnung_nummer` ON `rechnungen` (`firma_id`,`nummer`);--> statement-breakpoint
CREATE INDEX `rechnung_status` ON `rechnungen` (`firma_id`,`status`);--> statement-breakpoint
CREATE TABLE `sitzungen` (
	`id` text PRIMARY KEY NOT NULL,
	`nutzer_id` integer NOT NULL,
	`laeuft_ab_am` integer NOT NULL,
	FOREIGN KEY (`nutzer_id`) REFERENCES `nutzer`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `steuerstatus` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`art` text NOT NULL,
	`versteuerung` text,
	`gueltig_ab` text NOT NULL,
	`gueltig_bis` text,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `textbausteine` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`dokumenttyp` text NOT NULL,
	`schluessel` text NOT NULL,
	`text` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `textbaustein_schluessel` ON `textbausteine` (`firma_id`,`dokumenttyp`,`schluessel`);--> statement-breakpoint
CREATE TABLE `vorlagen` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`version` integer NOT NULL,
	`konfiguration` text NOT NULL,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `vorlage_version` ON `vorlagen` (`firma_id`,`version`);--> statement-breakpoint
CREATE TABLE `zahlungen` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`rechnung_id` integer NOT NULL,
	`datum` text NOT NULL,
	`betrag_cent` integer NOT NULL,
	`notiz` text DEFAULT '' NOT NULL,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`rechnung_id`) REFERENCES `rechnungen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `zahlungsbedingungen` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`name` text NOT NULL,
	`art` text NOT NULL,
	`tage` integer DEFAULT 0 NOT NULL,
	`text_vorlage` text DEFAULT '' NOT NULL,
	`ist_standard` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
