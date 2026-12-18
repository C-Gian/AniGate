-- Task 013: i dati utente passano su To:Tally. Restano media, episodes, kv_cache e
-- provider_state; sessions rifatta (token To:Tally cifrato), outbox nuova (coda di uscita).
DROP TABLE `legacy_notifications`;--> statement-breakpoint
DROP TABLE `legacy_progress`;--> statement-breakpoint
DROP TABLE `legacy_watchlist`;--> statement-breakpoint
DROP TABLE `local_device`;--> statement-breakpoint
DROP TABLE `notifications`;--> statement-breakpoint
DROP TABLE `progress`;--> statement-breakpoint
DROP TABLE `sessions`;--> statement-breakpoint
DROP TABLE `sync_meta`;--> statement-breakpoint
DROP TABLE `sync_peers`;--> statement-breakpoint
DROP TABLE `user_settings`;--> statement-breakpoint
DROP TABLE `users`;--> statement-breakpoint
DROP TABLE `watchlist`;--> statement-breakpoint
CREATE TABLE `outbox` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`session_id` text NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`payload` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `outbox_next_idx` ON `outbox` (`next_attempt_at`);--> statement-breakpoint
CREATE INDEX `outbox_user_kind_idx` ON `outbox` (`user_id`,`kind`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`totally_user_id` text NOT NULL,
	`email` text NOT NULL,
	`display_name` text,
	`refresh_token_enc` text NOT NULL,
	`refresh_expires_at` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL
);
