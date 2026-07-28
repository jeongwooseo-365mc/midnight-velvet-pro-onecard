CREATE TABLE `match_load_state` (
	`room_id` text NOT NULL,
	`player_id` text NOT NULL,
	`loaded` integer DEFAULT false NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`room_id`, `player_id`)
);
--> statement-breakpoint
CREATE TABLE `matchmaking_queue` (
	`user_id` text PRIMARY KEY NOT NULL,
	`mode` text NOT NULL,
	`queued_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`heartbeat_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`claim_id` text
);
--> statement-breakpoint
CREATE INDEX `matchmaking_queue_mode_idx` ON `matchmaking_queue` (`mode`,`queued_at`);--> statement-breakpoint
CREATE INDEX `matchmaking_queue_heartbeat_idx` ON `matchmaking_queue` (`heartbeat_at`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_users` (
	`id` text PRIMARY KEY NOT NULL,
	`nickname` text NOT NULL,
	`nickname_key` text NOT NULL,
	`password` text NOT NULL,
	`velvet` integer DEFAULT 0 NOT NULL,
	`xp` integer DEFAULT 0 NOT NULL,
	`equipped_icon_id` text DEFAULT 'moon-deer' NOT NULL,
	`equipped_frame_tier` integer DEFAULT 1 NOT NULL,
	`music_volume` integer DEFAULT 35 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_users`("id", "nickname", "nickname_key", "password", "velvet", "xp", "equipped_icon_id", "equipped_frame_tier", "music_volume", "created_at", "updated_at") SELECT "id", "nickname", "nickname_key", "password", "velvet", "xp", "equipped_icon_id", "equipped_frame_tier", "music_volume", "created_at", "updated_at" FROM `users`;--> statement-breakpoint
DROP TABLE `users`;--> statement-breakpoint
ALTER TABLE `__new_users` RENAME TO `users`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `users_nickname_key_unique` ON `users` (`nickname_key`);