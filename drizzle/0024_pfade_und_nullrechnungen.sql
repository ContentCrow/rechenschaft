-- Pfade der Ablage einheitlich mit „/“: Unter Windows angelegte Bestände waren nach einer
-- Wiederherstellung auf macOS oder Linux nicht lesbar.
UPDATE `dateien` SET `pfad` = replace(`pfad`, '\', '/') WHERE instr(`pfad`, '\') > 0;--> statement-breakpoint
-- Rechnungen über 0 € haben nichts offen und gelten mit dem Abschluss als bezahlt.
UPDATE `rechnungen` SET `status` = 'bezahlt' WHERE `typ` = 'rechnung' AND `status` = 'offen' AND `summe_brutto_cent` = 0 AND `nummer` IS NOT NULL;
