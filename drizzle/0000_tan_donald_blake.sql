CREATE TABLE `game_actions` (
	`id` text PRIMARY KEY NOT NULL,
	`game_id` text NOT NULL,
	`request_id` text NOT NULL,
	`player_id` text NOT NULL,
	`turn_number` integer NOT NULL,
	`action_type` text NOT NULL,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `game_actions_request_unique` ON `game_actions` (`game_id`,`request_id`);--> statement-breakpoint
CREATE INDEX `game_actions_turn_idx` ON `game_actions` (`game_id`,`turn_number`);--> statement-breakpoint
CREATE TABLE `game_results` (
	`game_id` text PRIMARY KEY NOT NULL,
	`result_json` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE `games` (
	`id` text PRIMARY KEY NOT NULL,
	`room_id` text NOT NULL,
	`mode` text NOT NULL,
	`status` text DEFAULT 'playing' NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`turn_number` integer DEFAULT 1 NOT NULL,
	`active_player_id` text,
	`state_json` text NOT NULL,
	`pot` integer DEFAULT 0 NOT NULL,
	`started_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`finished_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `games_room_unique` ON `games` (`room_id`);--> statement-breakpoint
CREATE INDEX `games_status_idx` ON `games` (`status`);--> statement-breakpoint
CREATE TABLE `icons` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`image` text NOT NULL,
	`price` integer DEFAULT 0 NOT NULL,
	`velvet_bonus_bps` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE `room_players` (
	`room_id` text NOT NULL,
	`player_id` text NOT NULL,
	`user_id` text,
	`nickname` text NOT NULL,
	`icon_id` text NOT NULL,
	`icon_image` text NOT NULL,
	`level` integer DEFAULT 1 NOT NULL,
	`is_bot` integer DEFAULT false NOT NULL,
	`ready` integer DEFAULT false NOT NULL,
	`seat_no` integer NOT NULL,
	`joined_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`room_id`, `player_id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `room_players_seat_unique` ON `room_players` (`room_id`,`seat_no`);--> statement-breakpoint
CREATE INDEX `room_players_user_idx` ON `room_players` (`user_id`);--> statement-breakpoint
CREATE TABLE `rooms` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`title` text NOT NULL,
	`mode` text NOT NULL,
	`host_user_id` text NOT NULL,
	`host_nickname` text NOT NULL,
	`status` text DEFAULT 'waiting' NOT NULL,
	`max_players` integer DEFAULT 4 NOT NULL,
	`game_id` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rooms_code_unique` ON `rooms` (`code`);--> statement-breakpoint
CREATE INDEX `rooms_status_updated_idx` ON `rooms` (`status`,`updated_at`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`token` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`expires_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `user_icons` (
	`user_id` text NOT NULL,
	`icon_id` text NOT NULL,
	`acquired_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`user_id`, `icon_id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`nickname` text NOT NULL,
	`nickname_key` text NOT NULL,
	`password` text NOT NULL,
	`velvet` integer DEFAULT 12000000 NOT NULL,
	`xp` integer DEFAULT 0 NOT NULL,
	`equipped_icon_id` text DEFAULT 'moon-deer' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_nickname_key_unique` ON `users` (`nickname_key`);