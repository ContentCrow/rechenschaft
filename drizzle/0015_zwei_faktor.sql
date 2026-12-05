CREATE TABLE `anmeldevorgaenge` (
	`id` text PRIMARY KEY NOT NULL,
	`nutzer_id` integer NOT NULL,
	`laeuft_ab_am` integer NOT NULL,
	`weiter` text DEFAULT '/' NOT NULL,
	`fehlversuche` integer DEFAULT 0 NOT NULL,
	`email_code_hash` text,
	`email_gesendet_am` integer,
	`email_sendungen` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`nutzer_id`) REFERENCES `nutzer`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `firmen` ADD `verwaltung` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `nutzer` ADD `totp_geheimnis` text;--> statement-breakpoint
ALTER TABLE `nutzer` ADD `totp_neu` text;--> statement-breakpoint
ALTER TABLE `nutzer` ADD `totp_seit` integer;--> statement-breakpoint
ALTER TABLE `nutzer` ADD `totp_letzter_schritt` integer;--> statement-breakpoint
ALTER TABLE `nutzer` ADD `notfallcodes` text DEFAULT '[]' NOT NULL;