// Cache: a copy of what is on the IMAP servers. Deleted and rebuilt whenever
// this schema changes (run `pnpm db:cache:generate` after editing), so never
// store anything here that exists only in Postis; that goes into app.db.
// No foreign keys to app.db: `accountId` is just the mail account's id.
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const folder = sqliteTable(
	'folder',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		accountId: text('account_id').notNull(),
		path: text('path').notNull(),
		name: text('name').notNull(),
		parentPath: text('parent_path').notNull().default(''),
		delimiter: text('delimiter').notNull().default('/'),
		/** \Inbox, \Sent, \Drafts, \Trash, \Junk, \Archive, \All, \Flagged or null */
		specialUse: text('special_use'),
		subscribed: integer('subscribed', { mode: 'boolean' }).notNull().default(true),
		/** false for \Noselect folders that only group others */
		selectable: integer('selectable', { mode: 'boolean' }).notNull().default(true),
		// IMAP sync state; bigints as strings
		uidValidity: text('uid_validity'),
		uidNext: integer('uid_next'),
		highestModseq: text('highest_modseq'),
		/** messages on the server (not only the cached ones) */
		total: integer('total').notNull().default(0),
		unseen: integer('unseen').notNull().default(0),
		syncedAt: integer('synced_at', { mode: 'timestamp_ms' })
	},
	(t) => [uniqueIndex('folder_account_path_idx').on(t.accountId, t.path)]
);
export type Folder = typeof folder.$inferSelect;

export type Address = { name: string; address: string };

export const message = sqliteTable(
	'message',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		folderId: integer('folder_id')
			.notNull()
			.references(() => folder.id, { onDelete: 'cascade' }),
		uid: integer('uid').notNull(),
		messageId: text('message_id'),
		inReplyTo: text('in_reply_to'),
		references: text('references'),
		/** conversation: the first Message-ID in References, else the parent's thread, else its own */
		threadKey: text('thread_key'),
		subject: text('subject').notNull().default(''),
		from: text('from', { mode: 'json' }).$type<Address[]>().notNull().default([]),
		to: text('to', { mode: 'json' }).$type<Address[]>().notNull().default([]),
		cc: text('cc', { mode: 'json' }).$type<Address[]>().notNull().default([]),
		date: integer('date', { mode: 'timestamp_ms' }).notNull(),
		size: integer('size').notNull().default(0),
		seen: integer('seen', { mode: 'boolean' }).notNull().default(false),
		flagged: integer('flagged', { mode: 'boolean' }).notNull().default(false),
		answered: integer('answered', { mode: 'boolean' }).notNull().default(false),
		draft: integer('draft', { mode: 'boolean' }).notNull().default(false),
		hasAttachments: integer('has_attachments', { mode: 'boolean' }).notNull().default(false),
		/** sha256 of the full message in cache/blobs, once downloaded */
		blob: text('blob')
	},
	(t) => [
		uniqueIndex('message_folder_uid_idx').on(t.folderId, t.uid),
		index('message_folder_date_idx').on(t.folderId, t.date),
		index('message_thread_idx').on(t.threadKey),
		index('message_message_id_idx').on(t.messageId)
	]
);
export type Message = typeof message.$inferSelect;
