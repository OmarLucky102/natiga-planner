CREATE TABLE `idea_links` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`idea_id` text NOT NULL,
	`task_id` text,
	`project_id` text,
	`to_idea_id` text,
	FOREIGN KEY (`user_id`,`idea_id`) REFERENCES `ideas`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`,`task_id`) REFERENCES `tasks`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`,`project_id`) REFERENCES `projects`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`,`to_idea_id`) REFERENCES `ideas`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "idea_links_one_target" CHECK((task_id is not null) + (project_id is not null) + (to_idea_id is not null) = 1),
	CONSTRAINT "idea_links_not_itself" CHECK(to_idea_id is null or to_idea_id <> idea_id)
);
--> statement-breakpoint
CREATE INDEX `idea_links_by_task` ON `idea_links` (`user_id`,`task_id`);--> statement-breakpoint
CREATE INDEX `idea_links_by_project` ON `idea_links` (`user_id`,`project_id`);--> statement-breakpoint
CREATE INDEX `idea_links_by_to_idea` ON `idea_links` (`user_id`,`to_idea_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `idea_links_task_once` ON `idea_links` (`user_id`,`idea_id`,`task_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `idea_links_project_once` ON `idea_links` (`user_id`,`idea_id`,`project_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `idea_links_idea_once` ON `idea_links` (`user_id`,`idea_id`,`to_idea_id`);--> statement-breakpoint
CREATE TABLE `ideas` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`text` text NOT NULL,
	`date` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ideas_date" CHECK(date is null or date glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
CREATE INDEX `ideas_by_date` ON `ideas` (`user_id`,`date`);--> statement-breakpoint
CREATE INDEX `ideas_by_created` ON `ideas` (`user_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `ideas_owner` ON `ideas` (`user_id`,`id`);