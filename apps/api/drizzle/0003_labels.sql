CREATE TABLE `labels` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`color` text NOT NULL,
	`icon` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "labels_color" CHECK(color in ('blue', 'violet', 'amber', 'teal', 'slate', 'brown', 'pink'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `labels_owner` ON `labels` (`user_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `labels_name` ON `labels` (`user_id`,`name`);--> statement-breakpoint
CREATE TABLE `project_labels` (
	`user_id` text NOT NULL,
	`project_id` text NOT NULL,
	`label_id` text NOT NULL,
	PRIMARY KEY(`user_id`, `project_id`, `label_id`),
	FOREIGN KEY (`user_id`,`project_id`) REFERENCES `projects`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`,`label_id`) REFERENCES `labels`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `project_labels_by_label` ON `project_labels` (`user_id`,`label_id`);--> statement-breakpoint
CREATE TABLE `task_labels` (
	`user_id` text NOT NULL,
	`task_id` text NOT NULL,
	`label_id` text NOT NULL,
	PRIMARY KEY(`user_id`, `task_id`, `label_id`),
	FOREIGN KEY (`user_id`,`task_id`) REFERENCES `tasks`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`,`label_id`) REFERENCES `labels`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `task_labels_by_label` ON `task_labels` (`user_id`,`label_id`);