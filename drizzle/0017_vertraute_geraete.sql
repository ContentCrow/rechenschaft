CREATE TABLE `vertraute_geraete` (
	`id` text PRIMARY KEY NOT NULL,
	`nutzer_id` integer NOT NULL,
	`netz` text NOT NULL,
	`geraet` text DEFAULT '' NOT NULL,
	`erstellt_am` integer NOT NULL,
	`zuletzt_am` integer NOT NULL,
	`laeuft_ab_am` integer NOT NULL,
	FOREIGN KEY (`nutzer_id`) REFERENCES `nutzer`(`id`) ON UPDATE no action ON DELETE cascade
);
