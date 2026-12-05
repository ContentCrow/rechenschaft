CREATE TABLE `anmeldungen` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`zeit` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`email` text NOT NULL,
	`nutzer_id` integer,
	`ergebnis` text NOT NULL,
	`ip` text DEFAULT '' NOT NULL,
	`geraet` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`nutzer_id`) REFERENCES `nutzer`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `anmeldungen_zeit` ON `anmeldungen` (`zeit`);--> statement-breakpoint
CREATE TABLE `fehlerprotokoll` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`zeit` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`pfad` text NOT NULL,
	`status` integer NOT NULL,
	`meldung` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `nutzer` ADD `rolle` text DEFAULT 'admin' NOT NULL;--> statement-breakpoint
ALTER TABLE `sitzungen` ADD `erstellt_am` integer;--> statement-breakpoint
ALTER TABLE `sitzungen` ADD `geraet` text DEFAULT '' NOT NULL;