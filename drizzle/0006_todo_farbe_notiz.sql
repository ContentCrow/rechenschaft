ALTER TABLE `todos` ADD `notiz_id` integer REFERENCES notizen(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `todos` ADD `farbe` text;