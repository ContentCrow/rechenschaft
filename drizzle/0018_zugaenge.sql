CREATE TABLE `einladungen` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`vorname` text DEFAULT '' NOT NULL,
	`nachname` text DEFAULT '' NOT NULL,
	`firmenname` text DEFAULT '' NOT NULL,
	`erstellt_von` integer,
	`erstellt_am` integer NOT NULL,
	`laeuft_ab_am` integer NOT NULL,
	`angenommen_am` integer,
	`nutzer_id` integer,
	FOREIGN KEY (`erstellt_von`) REFERENCES `nutzer`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`nutzer_id`) REFERENCES `nutzer`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `instanz_einstellungen` (
	`schluessel` text PRIMARY KEY NOT NULL,
	`wert` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `passwort_links` (
	`id` text PRIMARY KEY NOT NULL,
	`nutzer_id` integer NOT NULL,
	`erstellt_am` integer NOT NULL,
	`laeuft_ab_am` integer NOT NULL,
	`benutzt_am` integer,
	FOREIGN KEY (`nutzer_id`) REFERENCES `nutzer`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `nutzer` ADD `freigegeben` integer DEFAULT true NOT NULL;