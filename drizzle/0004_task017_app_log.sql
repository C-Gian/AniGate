CREATE TABLE `app_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` text NOT NULL,
	`level` text NOT NULL,
	`source` text NOT NULL,
	`area` text NOT NULL,
	`message` text NOT NULL,
	`detail` text,
	`count` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `app_log_at_idx` ON `app_log` (`at`,`id`);