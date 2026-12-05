-- Standard-Schlusstext wie bei invoiz: Hinweis auf maschinelle Erstellung ergänzen (nur, wenn noch unverändert)
UPDATE `textbausteine` SET `text` = 'Diese Rechnung wurde maschinell erstellt und ist ohne Unterschrift gültig.' || char(10) || 'Wir bedanken uns für Ihren Auftrag und freuen uns auf die weitere Zusammenarbeit.'
WHERE `dokumenttyp` = 'rechnung' AND `schluessel` = 'schluss' AND `text` = 'Wir bedanken uns für Ihren Auftrag und freuen uns auf die weitere Zusammenarbeit.';
--> statement-breakpoint
UPDATE `rechnungen` SET `schlusstext` = 'Diese Rechnung wurde maschinell erstellt und ist ohne Unterschrift gültig.' || char(10) || 'Wir bedanken uns für Ihren Auftrag und freuen uns auf die weitere Zusammenarbeit.'
WHERE `status` = 'entwurf' AND `schlusstext` = 'Wir bedanken uns für Ihren Auftrag und freuen uns auf die weitere Zusammenarbeit.';
