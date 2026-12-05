CREATE TABLE `sicherung_einstellungen` (
	`id` integer PRIMARY KEY NOT NULL,
	`passwort` text NOT NULL,
	`notfallblatt_bestaetigt_am` integer,
	`notfallblatt_fassung` text,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sicherung_laeufe` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`art` text NOT NULL,
	`ziel_id` integer,
	`generation` text,
	`beginn` integer NOT NULL,
	`ende` integer,
	`ok` integer DEFAULT false NOT NULL,
	`meldung` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`ziel_id`) REFERENCES `sicherung_ziele`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sicherung_lauf_ziel` ON `sicherung_laeufe` (`ziel_id`,`beginn`);--> statement-breakpoint
CREATE TABLE `sicherung_ziele` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`art` text NOT NULL,
	`name` text NOT NULL,
	`adresse` text NOT NULL,
	`zugang` text,
	`aktiv` integer DEFAULT true NOT NULL,
	`letzte_sicherung_am` integer,
	`letzte_probe_am` integer,
	`letztes_aufraeumen_am` integer,
	`letzter_fehler` text,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL
);
