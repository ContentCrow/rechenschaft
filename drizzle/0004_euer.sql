CREATE TABLE `anlagen` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`bezeichnung` text NOT NULL,
	`anschaffungsdatum` text NOT NULL,
	`zahlungsdatum` text,
	`betrag_brutto_cent` integer NOT NULL,
	`steuersatz_hundertstel` integer DEFAULT 1900 NOT NULL,
	`betrag_netto_cent` integer NOT NULL,
	`anschaffungskosten_cent` integer NOT NULL,
	`vorsteuer_abziehbar` integer DEFAULT false NOT NULL,
	`methode` text NOT NULL,
	`nutzungsdauer_jahre` integer DEFAULT 1 NOT NULL,
	`bemerkung` text DEFAULT '' NOT NULL,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `finanzierungen` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`datum` text NOT NULL,
	`art` text NOT NULL,
	`betrag_cent` integer NOT NULL,
	`beschreibung` text DEFAULT '' NOT NULL,
	`quelle` text DEFAULT 'neu' NOT NULL,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `steuerschaetzungen` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`jahr` integer NOT NULL,
	`werte` text NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `steuerschaetzung_jahr` ON `steuerschaetzungen` (`firma_id`,`jahr`);--> statement-breakpoint
CREATE TABLE `wechselkurse` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`waehrung` text NOT NULL,
	`jahr` integer NOT NULL,
	`kurs_e8` integer NOT NULL,
	`quelle` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `wechselkurs_jahr` ON `wechselkurse` (`firma_id`,`waehrung`,`jahr`);--> statement-breakpoint
ALTER TABLE `ausgaben` ADD `nummer` text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE `ausgaben` SET `nummer` = printf('%03d', `id`) WHERE `nummer` = '';--> statement-breakpoint
ALTER TABLE `ausgaben` ADD `bemerkung` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `ausgaben` ADD `quelle` text DEFAULT 'neu' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `ausgabe_nummer` ON `ausgaben` (`firma_id`,`nummer`);--> statement-breakpoint
ALTER TABLE `firmen` ADD `euer_waehrung` text DEFAULT '' NOT NULL;--> statement-breakpoint
INSERT INTO `nummernkreise` (`firma_id`, `dokumenttyp`, `stellen`, `naechste_nr`)
SELECT `id`, 'ausgabe', 3, 1 FROM `firmen` WHERE NOT EXISTS (
	SELECT 1 FROM `nummernkreise` n WHERE n.`firma_id` = `firmen`.`id` AND n.`dokumenttyp` = 'ausgabe'
);
