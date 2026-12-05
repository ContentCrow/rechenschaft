CREATE TABLE `angebot_positionen` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`angebot_id` integer NOT NULL,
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
	FOREIGN KEY (`angebot_id`) REFERENCES `angebote`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`artikel_id`) REFERENCES `artikel`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `angebote` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`status` text DEFAULT 'entwurf' NOT NULL,
	`nummer` text,
	`kunde_id` integer,
	`angebotsdatum` text NOT NULL,
	`gueltig_bis` text,
	`titel` text DEFAULT 'Angebot' NOT NULL,
	`anrede` text DEFAULT '' NOT NULL,
	`einleitung` text DEFAULT '' NOT NULL,
	`zahlungstext` text DEFAULT '' NOT NULL,
	`schlusstext` text DEFAULT '' NOT NULL,
	`summe_netto_cent` integer DEFAULT 0 NOT NULL,
	`summe_steuer_cent` integer DEFAULT 0 NOT NULL,
	`summe_brutto_cent` integer DEFAULT 0 NOT NULL,
	`firma_snapshot` text,
	`kunde_snapshot` text,
	`steuerstatus_snapshot` text,
	`vorlage_id` integer,
	`abgeschlossen_am` integer,
	`angenommen_am` text,
	`abgelehnt_am` text,
	`rechnung_id` integer,
	`notiz` text DEFAULT '' NOT NULL,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`kunde_id`) REFERENCES `kunden`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vorlage_id`) REFERENCES `vorlagen`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`rechnung_id`) REFERENCES `rechnungen`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `angebot_nummer` ON `angebote` (`firma_id`,`nummer`);--> statement-breakpoint
CREATE INDEX `angebot_status` ON `angebote` (`firma_id`,`status`);--> statement-breakpoint
INSERT INTO `nummernkreise` (`firma_id`, `dokumenttyp`, `trenner`, `datumsformat`, `stellen`, `naechste_nr`, `jaehrlich_zuruecksetzen`)
SELECT `id`, 'angebot', '-', 'JJJJ', 3, 1, 1 FROM `firmen` WHERE NOT EXISTS (
	SELECT 1 FROM `nummernkreise` n WHERE n.`firma_id` = `firmen`.`id` AND n.`dokumenttyp` = 'angebot'
);
