CREATE TABLE `ereignisse` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`zeit` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`nutzer_id` integer,
	`email` text DEFAULT '' NOT NULL,
	`art` text NOT NULL,
	`ok` integer DEFAULT true NOT NULL,
	`text` text DEFAULT '' NOT NULL,
	`ip` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`nutzer_id`) REFERENCES `nutzer`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ereignisse_zeit` ON `ereignisse` (`zeit`);