ALTER TABLE `sicherung_ziele` ADD `letzter_probe_versuch_am` integer;--> statement-breakpoint
ALTER TABLE `sicherung_ziele` ADD `probe_fehler` text;--> statement-breakpoint
ALTER TABLE `zahlungen` ADD `vorgang` text;--> statement-breakpoint
CREATE UNIQUE INDEX `zahlung_vorgang` ON `zahlungen` (`vorgang`);