CREATE TABLE `user_boost_inventory` (
	`user_id` text NOT NULL,
	`boost_id` text NOT NULL,
	`remaining_games` integer DEFAULT 0 NOT NULL,
	`purchased_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`user_id`, `boost_id`)
);
--> statement-breakpoint
ALTER TABLE `room_players` ADD `frame_tier` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `rooms` ADD `host_heartbeat_at` text;--> statement-breakpoint
ALTER TABLE `rooms` ADD `ready_deadline_at` text;--> statement-breakpoint
ALTER TABLE `users` ADD `equipped_frame_tier` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `music_volume` integer DEFAULT 35 NOT NULL;