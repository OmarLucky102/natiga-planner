-- The part about `users` is written by hand: the generated version dropped and rebuilt the table, which deletes every
-- row that refers to it.
ALTER TABLE `users` ADD `pay_day` integer DEFAULT 26 NOT NULL CONSTRAINT "users_pay_day" CHECK(pay_day between 1 and 31);--> statement-breakpoint
CREATE TABLE `money_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`monthly_limit` integer,
	`sort_order` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "money_categories_limit" CHECK(monthly_limit is null or monthly_limit > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `money_categories_owner` ON `money_categories` (`user_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `money_categories_name` ON `money_categories` (`user_id`,`name`);--> statement-breakpoint
CREATE TABLE `money_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`amount` integer NOT NULL,
	`date` text NOT NULL,
	`note` text,
	`category_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`,`category_id`) REFERENCES `money_categories`(`user_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "money_entries_kind" CHECK(kind in ('salary', 'income', 'expense', 'saving', 'investment')),
	CONSTRAINT "money_entries_amount" CHECK(amount > 0 or (amount < 0 and kind in ('saving', 'investment'))),
	CONSTRAINT "money_entries_category_of_expense" CHECK(category_id is null or kind = 'expense'),
	CONSTRAINT "money_entries_date" CHECK(date is null or date glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
CREATE INDEX `money_entries_by_date` ON `money_entries` (`user_id`,`date`);--> statement-breakpoint
CREATE INDEX `money_entries_by_category` ON `money_entries` (`user_id`,`category_id`);--> statement-breakpoint
INSERT INTO `money_categories` (id, user_id, name, sort_order, created_at, updated_at)
SELECT lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-a'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6))), users.id, case users.locale when 'ar' then c.ar else c.en end, c.n, unixepoch() * 1000, unixepoch() * 1000
FROM users, (select 0 n, 'أكل وشرب' ar, 'Food' en union all select 1 n, 'مواصلات' ar, 'Transport' en union all select 2 n, 'البيت والفواتير' ar, 'Home and bills' en union all select 3 n, 'صحة' ar, 'Health' en union all select 4 n, 'خروجات' ar, 'Going out' en union all select 5 n, 'مشتريات' ar, 'Shopping' en) c;
