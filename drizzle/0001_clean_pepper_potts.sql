CREATE TABLE `user_boosts` (
	`user_id` text PRIMARY KEY NOT NULL,
	`boost_id` text NOT NULL,
	`remaining_games` integer DEFAULT 0 NOT NULL,
	`purchased_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
DROP INDEX `games_room_unique`;--> statement-breakpoint
CREATE INDEX `games_room_idx` ON `games` (`room_id`);--> statement-breakpoint
ALTER TABLE `icons` ADD `xp_bonus_bps` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `icons` ADD `loss_protection_bps` integer DEFAULT 0 NOT NULL;