CREATE TABLE `episodes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`media_id` integer NOT NULL,
	`number` integer NOT NULL,
	`provider` text NOT NULL,
	`ep_id` text NOT NULL,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `episodes_media_number_provider_unique` ON `episodes` (`media_id`,`number`,`provider`);--> statement-breakpoint
CREATE TABLE `kv_cache` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`expires_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `media` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`anilist_id` integer NOT NULL,
	`title` text NOT NULL,
	`cover_url` text,
	`episodes_count` integer,
	`status` text,
	`season_year` integer,
	`availability` text DEFAULT 'ok' NOT NULL,
	`unavailable_at` text,
	`last_winning_provider` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `media_anilist_id_unique` ON `media` (`anilist_id`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`media_id` integer NOT NULL,
	`episode_number` integer NOT NULL,
	`airing_at` text NOT NULL,
	`seen` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `progress` (
	`media_id` integer NOT NULL,
	`episode_number` integer NOT NULL,
	`position_seconds` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`media_id`, `episode_number`),
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `provider_state` (
	`provider` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`consecutive_failures` integer DEFAULT 0 NOT NULL,
	`latency_ms` integer,
	`last_checked_at` text
);
--> statement-breakpoint
CREATE TABLE `watchlist` (
	`media_id` integer PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade
);
