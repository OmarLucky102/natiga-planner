-- The last statement is written by hand. The generated version rebuilt `tasks`, and dropping the old table deletes every
-- row that refers to it (see 0001).
CREATE TABLE `day_pages` (
	`user_id` text NOT NULL,
	`date` text NOT NULL,
	`water` integer DEFAULT 0 NOT NULL,
	`note` text,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `date`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "day_pages_water" CHECK(water between 0 and 8),
	CONSTRAINT "day_pages_date" CHECK(date is null or date glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
CREATE TABLE `week_goals` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`week_start` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`target` integer NOT NULL,
	`done` integer DEFAULT 0 NOT NULL,
	`at_most` integer DEFAULT false NOT NULL,
	`position` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "week_goals_kind" CHECK(kind in ('exercise', 'care', 'challenge')),
	CONSTRAINT "week_goals_done" CHECK(target between 1 and 12 and done between 0 and target + at_most),
	CONSTRAINT "week_goals_week_start" CHECK(week_start is null or week_start glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
CREATE INDEX `week_goals_by_week` ON `week_goals` (`user_id`,`week_start`);--> statement-breakpoint
CREATE TABLE `week_sheets` (
	`user_id` text NOT NULL,
	`week_start` text NOT NULL,
	`gratitude` text,
	`good` text,
	`bad` text,
	`lessons` text,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `week_start`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "week_sheets_week_start" CHECK(week_start is null or week_start glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
ALTER TABLE `tasks` ADD `planned_time` text CONSTRAINT "tasks_planned_time" CHECK(planned_time is null or planned_time glob '[0-2][0-9]:[0-5][0-9]');
