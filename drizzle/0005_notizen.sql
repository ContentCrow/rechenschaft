CREATE TABLE `notizen` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`kunde_id` integer,
	`datum` text NOT NULL,
	`text` text NOT NULL,
	`quelle` text DEFAULT 'neu' NOT NULL,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`kunde_id`) REFERENCES `kunden`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notiz_kunde` ON `notizen` (`kunde_id`,`datum`);--> statement-breakpoint
CREATE TABLE `todos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`kunde_id` integer,
	`titel` text NOT NULL,
	`beschreibung` text DEFAULT '' NOT NULL,
	`faellig_am` text,
	`status` text DEFAULT 'offen' NOT NULL,
	`erledigt_am` integer,
	`sortierung` integer DEFAULT 0 NOT NULL,
	`vereinbarung_id` integer,
	`periode_von` text,
	`periode_bis` text,
	`rechnung_id` integer,
	`quelle` text DEFAULT 'neu' NOT NULL,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`kunde_id`) REFERENCES `kunden`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`vereinbarung_id`) REFERENCES `vereinbarungen`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`rechnung_id`) REFERENCES `rechnungen`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `todo_status` ON `todos` (`firma_id`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `todo_abrechnung` ON `todos` (`vereinbarung_id`,`periode_bis`);--> statement-breakpoint
CREATE TABLE `vereinbarungen` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`kunde_id` integer NOT NULL,
	`gueltig_ab` text NOT NULL,
	`gueltig_bis` text,
	`stundensatz_cent` integer,
	`rechnungsempfaenger_id` integer,
	`rhythmus` text DEFAULT 'monatlich' NOT NULL,
	`umfang` text DEFAULT '' NOT NULL,
	`notiz` text DEFAULT '' NOT NULL,
	`todos_erzeugt_bis` text,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`kunde_id`) REFERENCES `kunden`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`rechnungsempfaenger_id`) REFERENCES `kunden`(`id`) ON UPDATE no action ON DELETE no action
);
