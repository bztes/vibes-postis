import * as v from 'valibot';
import { invalid } from '@sveltejs/kit';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { command, form, query } from '$app/server';
import { db } from '#lib/server/db/app/index.js';
import { mailAccount, mailIdentity } from '#lib/server/db/app/schema.js';
import { cache } from '#lib/server/db/cache/index.js';
import { folder } from '#lib/server/db/cache/schema.js';
import { requireUser, requireUserOr401 } from '#lib/server/auth.js';
import { encrypt } from '#lib/server/secret.js';
import { testLogin, type ImapSettings } from '#lib/server/mail/imap.js';
import { emitChange } from '#lib/server/mail/events.js';
import { closeOps } from '#lib/server/mail/ops.js';
import { startSync, stopSync, syncStatus } from '#lib/server/mail/sync.js';
import { ownedAccount } from '#lib/server/mail/access.js';
import { addAccountSchema, addIdentitySchema } from '#lib/schemas.js';

export const listAccounts = query(async () => {
	const me = requireUser();
	const rows = await db
		.select({
			id: mailAccount.id,
			name: mailAccount.name,
			email: mailAccount.email,
			imapHost: mailAccount.imapHost,
			imapPort: mailAccount.imapPort,
			smtpHost: mailAccount.smtpHost,
			smtpPort: mailAccount.smtpPort,
			username: mailAccount.username
		})
		.from(mailAccount)
		.where(eq(mailAccount.userId, me.id))
		.orderBy(asc(mailAccount.sortOrder), asc(mailAccount.createdAt));
	const identities = rows.length
		? await db
				.select({
					id: mailIdentity.id,
					accountId: mailIdentity.accountId,
					name: mailIdentity.name,
					email: mailIdentity.email
				})
				.from(mailIdentity)
				.where(
					inArray(
						mailIdentity.accountId,
						rows.map((r) => r.id)
					)
				)
				.orderBy(asc(mailIdentity.createdAt))
		: [];
	return rows.map((r) => ({
		...r,
		identities: identities.filter((i) => i.accountId === r.id),
		status: syncStatus(r.id)
	}));
});

/** Tries the usual host names when none is given. */
async function findImapServer(domain: string, username: string, password: string, port?: number) {
	let lastError = '';
	for (const host of [`mail.${domain}`, `imap.${domain}`, domain]) {
		const settings = { host, port: port ?? 993, tls: (port ?? 993) !== 143, username, password };
		const err = await testLogin(settings);
		if (!err) return { settings };
		// the server answered: no point trying other hosts
		if (err === 'Wrong username or password') return { error: err };
		lastError = err;
	}
	return {
		error: `No mail server found for ${domain} (${lastError}). Enter it under "Server settings".`
	};
}

export const addAccount = form(addAccountSchema, async (data, issue) => {
	const me = requireUser();
	const domain = data.email.split('@')[1];
	const username = data.username || data.email;

	const [existing] = await db
		.select({ id: mailAccount.id })
		.from(mailAccount)
		.where(and(eq(mailAccount.userId, me.id), eq(mailAccount.email, data.email)));
	if (existing) invalid(issue.email('You already added this account'));

	let imap: ImapSettings;
	if (data.imapHost) {
		const port = data.imapPort ?? 993;
		imap = { host: data.imapHost, port, tls: port !== 143, username, password: data._password };
		const err = await testLogin(imap);
		if (err)
			invalid(err === 'Wrong username or password' ? issue._password(err) : issue.imapHost(err));
	} else {
		const found = await findImapServer(domain, username, data._password, data.imapPort);
		if (found.error) {
			invalid(
				found.error === 'Wrong username or password' ? issue._password(found.error) : found.error
			);
		}
		imap = found.settings!;
	}

	const smtpHost = data.smtpHost || imap.host.replace(/^imap\./, 'smtp.');
	const smtpPort = data.smtpPort ?? 465;

	const [row] = await db
		.insert(mailAccount)
		.values({
			userId: me.id,
			name: data.name || me.name,
			email: data.email,
			imapHost: imap.host,
			imapPort: imap.port,
			imapTls: imap.tls,
			smtpHost,
			smtpPort,
			smtpTls: smtpPort !== 587 && smtpPort !== 25,
			username,
			passwordEnc: encrypt(data._password)
		})
		.returning({ id: mailAccount.id });

	startSync(row.id);
	emitChange({ type: 'account', accountId: row.id, userId: me.id });
	void listAccounts().refresh();
	return { id: row.id };
});

export const removeAccount = command(v.string(), async (id) => {
	const me = requireUserOr401();
	await ownedAccount(me.id, id);
	stopSync(id);
	closeOps(id);
	await db.delete(mailAccount).where(eq(mailAccount.id, id));
	// cached messages go with their folders (cascade)
	await cache.delete(folder).where(eq(folder.accountId, id));
	emitChange({ type: 'account', accountId: id, userId: me.id });
	void listAccounts().refresh();
});

/** Another address to send from with an account. Postis does not check that the server allows it. */
export const addIdentity = form(addIdentitySchema, async (data, issue) => {
	const me = requireUser();
	const account = await ownedAccount(me.id, data.accountId);
	if (data.email === account.email.toLowerCase())
		invalid(issue.email('This is the address of the account itself'));
	const [existing] = await db
		.select({ id: mailIdentity.id })
		.from(mailIdentity)
		.where(and(eq(mailIdentity.accountId, account.id), eq(mailIdentity.email, data.email)));
	if (existing) invalid(issue.email('You already added this address'));

	await db
		.insert(mailIdentity)
		.values({ accountId: account.id, name: data.name, email: data.email });
	void listAccounts().refresh();
});

export const removeIdentity = command(v.string(), async (id) => {
	const me = requireUserOr401();
	const [identity] = await db.select().from(mailIdentity).where(eq(mailIdentity.id, id));
	if (!identity) return;
	await ownedAccount(me.id, identity.accountId);
	await db.delete(mailIdentity).where(eq(mailIdentity.id, id));
	void listAccounts().refresh();
});
