ALTER TABLE `media` ADD `format` text;--> statement-breakpoint
ALTER TABLE `media` ADD `season` text;--> statement-breakpoint
ALTER TABLE `media` ADD `average_score` integer;--> statement-breakpoint
ALTER TABLE `media` ADD `next_episode` integer;--> statement-breakpoint
ALTER TABLE `progress` ADD `duration_seconds` integer;--> statement-breakpoint
ALTER TABLE `progress` ADD `watched_at` text;--> statement-breakpoint
-- Task 006: le liste diventano 4. "in pausa" (paused) confluisce in Watching. updated_at e
-- device_id restano invariati: ogni dispositivo fa la stessa conversione e le copie restano
-- uguali; i valori legacy che arrivano dalla sync o da un backup si convertono all'arrivo.
UPDATE `watchlist` SET `state` = 'watching' WHERE `state` = 'paused';
--> statement-breakpoint
UPDATE `legacy_watchlist` SET `state` = 'watching' WHERE `state` = 'paused';
