CREATE TABLE `benachrichtigung_einstellungen` (
	`firma_id` integer PRIMARY KEY NOT NULL,
	`aktiv` integer DEFAULT true NOT NULL,
	`rechnungen` integer DEFAULT true NOT NULL,
	`todos` integer DEFAULT true NOT NULL,
	`wiederholung` text DEFAULT 'einmal' NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `benachrichtigungen` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`art` text NOT NULL,
	`schluessel` text NOT NULL,
	`titel` text NOT NULL,
	`text` text DEFAULT '' NOT NULL,
	`url` text DEFAULT '/' NOT NULL,
	`gelesen_am` integer,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `benachrichtigung_schluessel` ON `benachrichtigungen` (`firma_id`,`schluessel`);--> statement-breakpoint
CREATE TABLE `push_abos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`geraet` text DEFAULT '' NOT NULL,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_abos_endpoint_unique` ON `push_abos` (`endpoint`);