CREATE TABLE `folder` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` text NOT NULL,
	`path` text NOT NULL,
	`name` text NOT NULL,
	`parent_path` text DEFAULT '' NOT NULL,
	`delimiter` text DEFAULT '/' NOT NULL,
	`special_use` text,
	`subscribed` integer DEFAULT true NOT NULL,
	`selectable` integer DEFAULT true NOT NULL,
	`uid_validity` text,
	`uid_next` integer,
	`highest_modseq` text,
	`total` integer DEFAULT 0 NOT NULL,
	`unseen` integer DEFAULT 0 NOT NULL,
	`synced_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `folder_account_path_idx` ON `folder` (`account_id`,`path`);--> statement-breakpoint
CREATE TABLE `message` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`folder_id` integer NOT NULL,
	`uid` integer NOT NULL,
	`message_id` text,
	`in_reply_to` text,
	`references` text,
	`thread_key` text,
	`subject` text DEFAULT '' NOT NULL,
	`from` text DEFAULT '[]' NOT NULL,
	`to` text DEFAULT '[]' NOT NULL,
	`cc` text DEFAULT '[]' NOT NULL,
	`date` integer NOT NULL,
	`size` integer DEFAULT 0 NOT NULL,
	`seen` integer DEFAULT false NOT NULL,
	`flagged` integer DEFAULT false NOT NULL,
	`answered` integer DEFAULT false NOT NULL,
	`draft` integer DEFAULT false NOT NULL,
	`has_attachments` integer DEFAULT false NOT NULL,
	`blob` text,
	FOREIGN KEY (`folder_id`) REFERENCES `folder`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `message_folder_uid_idx` ON `message` (`folder_id`,`uid`);--> statement-breakpoint
CREATE INDEX `message_folder_date_idx` ON `message` (`folder_id`,`date`);--> statement-breakpoint
CREATE INDEX `message_thread_idx` ON `message` (`thread_key`);--> statement-breakpoint
CREATE INDEX `message_message_id_idx` ON `message` (`message_id`);