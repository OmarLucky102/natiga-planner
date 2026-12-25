CREATE TABLE `areas` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`color` text NOT NULL,
	`sort_order` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "areas_color" CHECK(color in ('blue', 'violet', 'amber', 'teal', 'slate', 'brown', 'pink'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `areas_owner` ON `areas` (`user_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `areas_name` ON `areas` (`user_id`,`name`);--> statement-breakpoint
CREATE TABLE `auth_attempts` (
	`key` text NOT NULL,
	`window_start` integer NOT NULL,
	`count` integer NOT NULL,
	PRIMARY KEY(`key`, `window_start`)
);
--> statement-breakpoint
CREATE TABLE `auth_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`previous_token_hash` text,
	`rotated_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `auth_sessions_user` ON `auth_sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`area_id` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`note` text,
	`url` text,
	`status` text DEFAULT 'active' NOT NULL,
	`is_inbox` integer DEFAULT false NOT NULL,
	`start_date` text,
	`due_date` text,
	`completed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`,`area_id`) REFERENCES `areas`(`user_id`,`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "projects_kind" CHECK(kind in ('project', 'course')),
	CONSTRAINT "projects_status" CHECK(status in ('active', 'paused', 'done')),
	CONSTRAINT "projects_done_has_date" CHECK((status = 'done') = (completed_at is not null)),
	CONSTRAINT "projects_inbox_active" CHECK(is_inbox = 0 or (kind = 'project' and status = 'active')),
	CONSTRAINT "projects_start_date" CHECK(start_date is null or start_date glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "projects_due_date" CHECK(due_date is null or due_date glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "projects_date_order" CHECK(start_date is null or due_date is null or start_date <= due_date)
);
--> statement-breakpoint
CREATE INDEX `projects_by_area` ON `projects` (`user_id`,`area_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `projects_one_inbox` ON `projects` (`user_id`) WHERE is_inbox = 1;--> statement-breakpoint
CREATE UNIQUE INDEX `projects_owner` ON `projects` (`user_id`,`id`);--> statement-breakpoint
CREATE TABLE `task_postponements` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`task_id` text NOT NULL,
	`from_date` text NOT NULL,
	`to_date` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`,`task_id`) REFERENCES `tasks`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "task_postponements_from_date" CHECK(from_date is null or from_date glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "task_postponements_to_date" CHECK(to_date is null or to_date glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "task_postponements_forward" CHECK(to_date is null or to_date > from_date)
);
--> statement-breakpoint
CREATE INDEX `task_postponements_by_from_date` ON `task_postponements` (`user_id`,`from_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `task_postponements_once` ON `task_postponements` (`user_id`,`task_id`,`from_date`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`project_id` text NOT NULL,
	`title` text NOT NULL,
	`note` text,
	`url` text,
	`planned_date` text,
	`planned_minutes` integer,
	`position` integer NOT NULL,
	`completed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`,`project_id`) REFERENCES `projects`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "tasks_planned_date" CHECK(planned_date is null or planned_date glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "tasks_planned_minutes" CHECK(planned_minutes is null or planned_minutes between 1 and 1440)
);
--> statement-breakpoint
CREATE INDEX `tasks_by_project` ON `tasks` (`user_id`,`project_id`,`position`);--> statement-breakpoint
CREATE INDEX `tasks_by_planned_date` ON `tasks` (`user_id`,`planned_date`);--> statement-breakpoint
CREATE INDEX `tasks_by_completed_at` ON `tasks` (`user_id`,`completed_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `tasks_owner` ON `tasks` (`user_id`,`id`);--> statement-breakpoint
CREATE TABLE `time_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`task_id` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`,`task_id`) REFERENCES `tasks`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "time_entries_order" CHECK(ended_at is null or ended_at >= started_at)
);
--> statement-breakpoint
CREATE INDEX `time_entries_by_task` ON `time_entries` (`user_id`,`task_id`);--> statement-breakpoint
CREATE INDEX `time_entries_by_start` ON `time_entries` (`user_id`,`started_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `time_entries_one_running` ON `time_entries` (`user_id`) WHERE ended_at is null;--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`display_name` text NOT NULL,
	`password_hash` text NOT NULL,
	`locale` text NOT NULL,
	`time_zone` text NOT NULL,
	`week_start` integer DEFAULT 6 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "users_locale" CHECK(locale in ('ar', 'en')),
	CONSTRAINT "users_week_start" CHECK(week_start between 0 and 6)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);