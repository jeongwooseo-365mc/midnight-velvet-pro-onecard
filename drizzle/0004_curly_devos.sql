ALTER TABLE `users` ADD `highest_frame_tier` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
UPDATE `users`
SET `highest_frame_tier` = MIN(
  11,
  MAX(
    1,
    `equipped_frame_tier`,
    CAST(((CAST(MAX(0, `xp`) / 100 AS INTEGER) + 1) / 10) AS INTEGER) + 1
  )
);
