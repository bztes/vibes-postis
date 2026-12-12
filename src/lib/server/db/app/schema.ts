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
	email: text('email').notNull().unique(),
	name: text('name').notNull().default(''),
	passwordHash: text('password_hash').notNull(),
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
		/** 'mfa' = password ok, second factor still missing */
		stage: text('stage', { enum: ['full', 'mfa'] })
			.notNull()
			.default('full'),
		/** wrong second-factor codes entered in this (pending) session */
		mfaFailures: integer('mfa_failures').notNull().default(0)
	},
	(t) => [index('session_user_idx').on(t.userId)]
);

export type TotpData = { secret: string; lastStep: number };
/** sha256 of a one-time recovery code */
export type RecoveryData = { hash: string };
/** A WebAuthn credential; ids and key are base64url. */
export type PasskeyData = {
	credentialId: string;
	publicKey: string;
	/** signature counter, 0 for most synced passkeys */
	counter: number;
	transports?: string[];
	/** synced to other devices (password manager, iCloud Keychain, …) */
	backedUp: boolean;
	name: string;
};

/** Login credentials besides the password (TOTP, recovery codes, passkeys). */
export const credential = sqliteTable(
	'credential',
	{
		id: id(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		/** totp_pending = setup started but not confirmed with a code yet */
		type: text('type', { enum: ['totp', 'totp_pending', 'recovery', 'passkey'] }).notNull(),
		data: text('data', { mode: 'json' }).$type<TotpData | RecoveryData | PasskeyData>().notNull(),
		createdAt: createdAt(),
		lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' })
	},
	(t) => [index('credential_user_type_idx').on(t.userId, t.type)]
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

/** A one-time sign-up link an admin sent to someone. Works while sign-up is closed. */
export const invite = sqliteTable('invite', {
	/** sha256 of the invite token; the raw token only lives in the link */
	id: text('id').primaryKey(),
	email: text('email').notNull().unique(),
	role: text('role', { enum: ['admin', 'user'] })
		.notNull()
		.default('user'),
	invitedBy: text('invited_by')
		.notNull()
		.references(() => user.id, { onDelete: 'cascade' }),
	expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
	createdAt: createdAt()
});
