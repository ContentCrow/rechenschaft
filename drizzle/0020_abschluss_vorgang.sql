ALTER TABLE `rechnungen` ADD `abschluss_vorgang` text;--> statement-breakpoint
ALTER TABLE `rechnungen` ADD `ausgegeben_am` integer;--> statement-breakpoint
-- Bestand: Ob ein XML schon abgerufen wurde, ist nicht festgehalten. Vorsichtig: Jede Rechnung mit
-- archiviertem PDF oder XML gilt als ausgegeben (Rücknahme gesperrt, Storno bleibt möglich).
UPDATE `rechnungen` SET `ausgegeben_am` = coalesce(`abgeschlossen_am`, `geaendert_am`) WHERE `ausgegeben_am` IS NULL AND (`pdf_datei_id` IS NOT NULL OR `xml_datei_id` IS NOT NULL);
