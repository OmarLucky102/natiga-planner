-- Written by hand. The generated version rebuilt `tasks` and `users`, and dropping the old tables deletes every row that
-- refers to them: foreign keys cannot be switched off inside the transaction that migrations run in.
ALTER TABLE `users` ADD `day_minutes` integer DEFAULT 300 CONSTRAINT "users_day_minutes" CHECK(day_minutes is null or day_minutes between 1 and 1440);--> statement-breakpoint
ALTER TABLE `tasks` ADD `priority` text DEFAULT 'normal' NOT NULL CONSTRAINT "tasks_priority" CHECK(priority in ('high', 'normal', 'low'));--> statement-breakpoint
ALTER TABLE `tasks` ADD `day_order` integer;--> statement-breakpoint
CREATE TABLE `task_repeats` (
	`task_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`weekdays` integer,
	`month_day` integer,
	`date` text NOT NULL,
	`previous_task_id` text,
	FOREIGN KEY (`previous_task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`user_id`,`task_id`) REFERENCES `tasks`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "task_repeats_one_rule" CHECK((weekdays is null) <> (month_day is null)),
	CONSTRAINT "task_repeats_weekdays" CHECK(weekdays is null or weekdays between 1 and 127),
	CONSTRAINT "task_repeats_month_day" CHECK(month_day is null or month_day between 1 and 31),
	CONSTRAINT "task_repeats_date" CHECK(date is null or date glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
CREATE INDEX `task_repeats_by_task` ON `task_repeats` (`user_id`,`task_id`);--> statement-breakpoint
CREATE INDEX `task_repeats_by_previous` ON `task_repeats` (`previous_task_id`);
