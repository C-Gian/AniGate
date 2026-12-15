CREATE TABLE `legacy_notifications` (
	`id` integer PRIMARY KEY NOT NULL,
	`media_id` integer NOT NULL,
	`episode_number` integer NOT NULL,
	`airing_at` text NOT NULL,
	`seen` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `legacy_progress` (
	`media_id` integer NOT NULL,
	`episode_number` integer NOT NULL,
	`position_seconds` integer NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`media_id`, `episode_number`)
);
--> statement-breakpoint
CREATE TABLE `legacy_watchlist` (
	`media_id` integer PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `local_device` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `sync_meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sync_peers` (
	`device_id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`host` text NOT NULL,
	`port` integer NOT NULL,
	`shared_key` text NOT NULL,
	`paired_at` text NOT NULL,
	`last_sync_at` text,
	`last_attempt_at` text,
	`last_error` text,
	`pull_cursor` integer DEFAULT 0 NOT NULL,
	`push_cursor` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `user_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL,
	`device_id` text NOT NULL,
	`deleted_at` text,
	`rev` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `user_settings_rev_idx` ON `user_settings` (`rev`);--> statement-breakpoint
CREATE UNIQUE INDEX `user_settings_user_key_unique` ON `user_settings` (`user_id`,`key`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`device_id` text NOT NULL,
	`deleted_at` text,
	`rev` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);--> statement-breakpoint
CREATE INDEX `users_rev_idx` ON `users` (`rev`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_progress` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`media_id` integer NOT NULL,
	`episode_number` integer NOT NULL,
	`position_seconds` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL,
	`device_id` text NOT NULL,
	`deleted_at` text,
	`rev` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
-- Task 003: i dati senza account restano in legacy_progress finché il primo account registrato non li riceve.
INSERT INTO `legacy_progress`("media_id", "episode_number", "position_seconds", "updated_at") SELECT "media_id", "episode_number", "position_seconds", "updated_at" FROM `progress`;--> statement-breakpoint
DROP TABLE `progress`;--> statement-breakpoint
ALTER TABLE `__new_progress` RENAME TO `progress`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `progress_rev_idx` ON `progress` (`rev`);--> statement-breakpoint
CREATE UNIQUE INDEX `progress_user_media_episode_unique` ON `progress` (`user_id`,`media_id`,`episode_number`);--> statement-breakpoint
CREATE TABLE `__new_notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`media_id` integer NOT NULL,
	`episode_number` integer NOT NULL,
	`airing_at` text NOT NULL,
	`seen` integer DEFAULT false NOT NULL,
	`updated_at` text NOT NULL,
	`device_id` text NOT NULL,
	`deleted_at` text,
	`rev` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `legacy_notifications`("id", "media_id", "episode_number", "airing_at", "seen") SELECT "id", "media_id", "episode_number", "airing_at", "seen" FROM `notifications`;--> statement-breakpoint
DROP TABLE `notifications`;--> statement-breakpoint
ALTER TABLE `__new_notifications` RENAME TO `notifications`;--> statement-breakpoint
CREATE INDEX `notifications_rev_idx` ON `notifications` (`rev`);--> statement-breakpoint
CREATE UNIQUE INDEX `notifications_user_media_episode_unique` ON `notifications` (`user_id`,`media_id`,`episode_number`);--> statement-breakpoint
CREATE TABLE `__new_watchlist` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`media_id` integer NOT NULL,
	`state` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`device_id` text NOT NULL,
	`deleted_at` text,
	`rev` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `legacy_watchlist`("media_id", "state", "created_at") SELECT "media_id", "state", "created_at" FROM `watchlist`;--> statement-breakpoint
DROP TABLE `watchlist`;--> statement-breakpoint
ALTER TABLE `__new_watchlist` RENAME TO `watchlist`;--> statement-breakpoint
CREATE INDEX `watchlist_rev_idx` ON `watchlist` (`rev`);--> statement-breakpoint
CREATE UNIQUE INDEX `watchlist_user_media_unique` ON `watchlist` (`user_id`,`media_id`);--> statement-breakpoint
INSERT INTO `sync_meta`("key", "value") VALUES ('rev', 0), ('remote_version', 0);
