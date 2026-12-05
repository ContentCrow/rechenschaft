CREATE TABLE `zeiten` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firma_id` integer NOT NULL,
	`kunde_id` integer,
	`datum` text NOT NULL,
	`beschreibung` text DEFAULT '' NOT NULL,
	`minuten` integer NOT NULL,
	`abgerechnet_minuten` integer,
	`todo_id` integer,
	`quelle` text DEFAULT 'neu' NOT NULL,
	`erstellt_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`geaendert_am` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`firma_id`) REFERENCES `firmen`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`kunde_id`) REFERENCES `kunden`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`todo_id`) REFERENCES `todos`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `zeit_kunde_datum` ON `zeiten` (`firma_id`,`kunde_id`,`datum`);--> statement-breakpoint
ALTER TABLE `vereinbarungen` ADD `kontingent_minuten` integer;--> statement-breakpoint
ALTER TABLE `vereinbarungen` ADD `gewerblich` integer DEFAULT true NOT NULL;