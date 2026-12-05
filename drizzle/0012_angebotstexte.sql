-- Textbausteine für Angebote (bestehende Firmen); neue Firmen bekommen sie bei der Einrichtung.
INSERT INTO `textbausteine` (`firma_id`, `dokumenttyp`, `schluessel`, `text`)
SELECT `id`, 'angebot', 'einleitung', 'vielen Dank für Ihre Anfrage. Wie besprochen biete ich Ihnen hiermit die folgenden Leistungen an:' FROM `firmen`
WHERE NOT EXISTS (SELECT 1 FROM `textbausteine` t WHERE t.`firma_id` = `firmen`.`id` AND t.`dokumenttyp` = 'angebot' AND t.`schluessel` = 'einleitung');
--> statement-breakpoint
INSERT INTO `textbausteine` (`firma_id`, `dokumenttyp`, `schluessel`, `text`)
SELECT `id`, 'angebot', 'hinweise', 'Preisänderungen vorbehalten.' || char(10) || 'Zahlbar innerhalb von 14 Tagen nach Erhalt der Rechnung.' FROM `firmen`
WHERE NOT EXISTS (SELECT 1 FROM `textbausteine` t WHERE t.`firma_id` = `firmen`.`id` AND t.`dokumenttyp` = 'angebot' AND t.`schluessel` = 'hinweise');
--> statement-breakpoint
INSERT INTO `textbausteine` (`firma_id`, `dokumenttyp`, `schluessel`, `text`)
SELECT `id`, 'angebot', 'schluss', 'Freundliche Grüße' || char(10) || '{unterschrift}' || char(10) || '{inhaber}' FROM `firmen`
WHERE NOT EXISTS (SELECT 1 FROM `textbausteine` t WHERE t.`firma_id` = `firmen`.`id` AND t.`dokumenttyp` = 'angebot' AND t.`schluessel` = 'schluss');
