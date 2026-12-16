// Important data: everything here is backed up and changes need a migration
// (`pnpm db:generate`). Mail itself lives on the IMAP server and in the cache.
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { APPEARANCE_DEFAULTS, SCHEME_IDS, THEMES } from '../../../theme.js';

const id = () =>
	text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
	integer('created_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date());

/** People who log into Postis. Not mail logins. */
export const user = sqliteTable('user', {
	id: id(),
	/** You sign in with it; sign-in links and confirmation codes go here. */
	email: text('email').notNull().unique(),
	name: text('name').notNull().default(''),
	role: text('role', { enum: ['admin', 'user'] })
		.notNull()
		.default('user'),
	/** light / dark / follow the system */
	theme: text('theme', { enum: THEMES }).notNull().default(APPEARANCE_DEFAULTS.theme),
	/** accent color scheme, see lib/theme.ts */
	scheme: text('scheme', { enum: SCHEME_IDS }).notNull().default(APPEARANCE_DEFAULTS.scheme),
	createdAt: createdAt()
});
export type User = typeof user.$inferSelect;

export const session = sqliteTable(
	'session',
	{
		/** sha256 of the session token; the raw token only lives in the cookie */
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		/** Last sign-in or "confirm it's you" (null for sessions from older versions). */
		verifiedAt: integer('verified_at', { mode: 'timestamp_ms' })
	},
	(t) => [index('session_user_idx').on(t.userId)]
);

/** A sign-in link that was sent out; the id is the SHA-256 of its token. Works once. */
export const loginToken = sqliteTable(
	'login_token',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		/** Where to go after signing in. */
		next: text('next').notNull().default('/'),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [index('login_token_user_idx').on(t.userId)]
);

/** A WebAuthn credential (its id is the row's `key`); the public key is base64url. */
export type PasskeyData = {
	publicKey: string;
	/** signature counter, 0 for most synced passkeys */
	counter: number;
	transports?: string[];
	/** synced to other devices (password manager, iCloud Keychain, …) */
	backedUp: boolean;
	name: string;
};

/** Login credentials (passkeys). */
export const credential = sqliteTable(
	'credential',
	{
		id: id(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		type: text('type', { enum: ['passkey'] }).notNull(),
		/** What a sign-in looks the credential up by, unique per type (passkey: the WebAuthn credential id). */
		key: text('key').notNull(),
		data: text('data', { mode: 'json' }).$type<PasskeyData>().notNull(),
		createdAt: createdAt(),
		lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' })
	},
	(t) => [
		index('credential_user_type_idx').on(t.userId, t.type),
		uniqueIndex('credential_type_key_unique').on(t.type, t.key)
	]
);

/** An IMAP/SMTP account a user reads mail from. */
export const mailAccount = sqliteTable(
	'mail_account',
	{
		id: id(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		/** sender name shown to recipients */
		name: text('name').notNull().default(''),
		email: text('email').notNull(),
		imapHost: text('imap_host').notNull(),
		imapPort: integer('imap_port').notNull().default(993),
		/** true = TLS from the start (993), false = STARTTLS (143) */
		imapTls: integer('imap_tls', { mode: 'boolean' }).notNull().default(true),
		smtpHost: text('smtp_host').notNull(),
		smtpPort: integer('smtp_port').notNull().default(465),
		/** true = TLS from the start (465), false = STARTTLS (587) */
		smtpTls: integer('smtp_tls', { mode: 'boolean' }).notNull().default(true),
		username: text('username').notNull(),
		/** AES-256-GCM with APP_SECRET, see server/secret.ts */
		passwordEnc: text('password_enc').notNull(),
		sortOrder: integer('sort_order').notNull().default(0),
		createdAt: createdAt()
	},
	(t) => [uniqueIndex('mail_account_user_email_idx').on(t.userId, t.email)]
);
export type MailAccount = typeof mailAccount.$inferSelect;

/**
 * Another address you can send from with an account (an alias). The account's
 * own name and email are the default sender and are not repeated here.
 */
export const mailIdentity = sqliteTable(
	'mail_identity',
	{
		id: id(),
		accountId: text('account_id')
			.notNull()
			.references(() => mailAccount.id, { onDelete: 'cascade' }),
		/** sender name shown to recipients; empty = the account's name */
		name: text('name').notNull().default(''),
		email: text('email').notNull(),
		createdAt: createdAt()
	},
	(t) => [uniqueIndex('mail_identity_account_email_idx').on(t.accountId, t.email)]
);
export type MailIdentity = typeof mailIdentity.$inferSelect;

/** Instance-wide settings changed by admins. Values are JSON. */
export const setting = sqliteTable('setting', {
	key: text('key').primaryKey(),
	value: text('value', { mode: 'json' }).notNull()
});
