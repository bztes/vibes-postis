CREATE TABLE `login_token` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`next` text DEFAULT '/' NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `login_token_user_idx` ON `login_token` (`user_id`);--> statement-breakpoint
-- invites become accounts added by an admin
DROP TABLE `invite`;--> statement-breakpoint
-- unfinished two-factor logins and the old credentials (TOTP, recovery codes) go away; passkeys stay
DELETE FROM `session` WHERE `stage` != 'full';--> statement-breakpoint
DELETE FROM `credential` WHERE `type` != 'passkey';--> statement-breakpoint
ALTER TABLE `credential` ADD `key` text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE `credential` SET `key` = json_extract(`data`, '$.credentialId'), `data` = json_remove(`data`, '$.credentialId');--> statement-breakpoint
CREATE UNIQUE INDEX `credential_type_key_unique` ON `credential` (`type`,`key`);--> statement-breakpoint
ALTER TABLE `session` ADD `verified_at` integer;--> statement-breakpoint
ALTER TABLE `session` DROP COLUMN `stage`;--> statement-breakpoint
ALTER TABLE `session` DROP COLUMN `mfa_failures`;--> statement-breakpoint
ALTER TABLE `user` DROP COLUMN `password_hash`;