CREATE TABLE `notice_devices` (
	`endpoint` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`session_id` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`,`session_id`) REFERENCES `auth_sessions`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notice_devices_by_session` ON `notice_devices` (`user_id`,`session_id`);--> statement-breakpoint
CREATE TABLE `notice_settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`appointments` integer DEFAULT true NOT NULL,
	`morning` integer DEFAULT true NOT NULL,
	`timer` integer DEFAULT true NOT NULL,
	`reminders` integer DEFAULT true NOT NULL,
	`morning_time` text DEFAULT '08:00' NOT NULL,
	`checked_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "notice_settings_morning_time" CHECK(morning_time glob '[0-2][0-9]:[0-5][0-9]')
);
--> statement-breakpoint
CREATE TABLE `sent_notices` (
	`user_id` text NOT NULL,
	`key` text NOT NULL,
	`sent_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `key`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `auth_sessions_owner` ON `auth_sessions` (`user_id`,`id`);