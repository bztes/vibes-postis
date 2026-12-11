// Admin only: users, invites and whether anyone may sign up.
import * as v from 'valibot';
import { error, invalid } from '@sveltejs/kit';
import { asc, eq, inArray } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { command, form, getRequestEvent, query } from '$app/server';
import { db } from '#lib/server/db/app/index.js';
import { invite, mailAccount, session, user } from '#lib/server/db/app/schema.js';
import { cache } from '#lib/server/db/cache/index.js';
import { folder } from '#lib/server/db/cache/schema.js';
import { requireAdmin, sha256 } from '#lib/server/auth.js';
import { getSetting, setSetting } from '#lib/server/settings.js';
import { removeTotp, usersWithTotp } from '#lib/server/totp.js';
import { closeOps } from '#lib/server/mail/ops.js';
import { stopSync } from '#lib/server/mail/sync.js';
import { email as emailSchema } from '#lib/schemas.js';

const INVITE_TTL = 7 * 24 * 60 * 60 * 1000;
const role = v.picklist(['admin', 'user']);

export const listUsers = query(async () => {
	requireAdmin();
	const [rows, withTotp] = await Promise.all([
		db
			.select({ id: user.id, email: user.email, name: user.name, role: user.role })
			.from(user)
			.orderBy(asc(user.createdAt)),
		usersWithTotp()
	]);
	return rows.map((r) => ({ ...r, mfa: withTotp.has(r.id) }));
});

export const listInvites = query(async () => {
	requireAdmin();
	const rows = await db
		.select({ id: invite.id, email: invite.email, role: invite.role, expiresAt: invite.expiresAt })
		.from(invite)
		.orderBy(asc(invite.createdAt));
	return rows.map((r) => ({ ...r, expired: r.expiresAt.getTime() < Date.now() }));
});

export const getSignupOpen = query(async () => {
	requireAdmin();
	return getSetting('signupOpen');
});

export const setSignupOpen = command(v.boolean(), async (open) => {
	requireAdmin();
	await setSetting('signupOpen', open);
	void getSignupOpen().refresh();
});

/** Creates an invite link for one email address. Replaces an earlier invite for it. */
export const createInvite = form(v.object({ email: emailSchema, role }), async (data, issue) => {
	const me = requireAdmin();
	const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, data.email));
	if (existing) invalid(issue.email('This email already has a login'));

	const token = randomBytes(32).toString('base64url');
	await db.transaction(async (tx) => {
		await tx.delete(invite).where(eq(invite.email, data.email));
		await tx.insert(invite).values({
			id: sha256(token),
			email: data.email,
			role: data.role,
			invitedBy: me.id,
			expiresAt: new Date(Date.now() + INVITE_TTL)
		});
	});

	void listInvites().refresh();
	const link = new URL(`/login?invite=${token}`, getRequestEvent().url.origin).href;
	// the raw token is only shown here, once
	return { email: data.email, link };
});

export const revokeInvite = command(v.string(), async (id) => {
	requireAdmin();
	await db.delete(invite).where(eq(invite.id, id));
	void listInvites().refresh();
});

export const setRole = command(v.object({ id: v.string(), role }), async ({ id, role }) => {
	const me = requireAdmin();
	if (id === me.id) error(400, 'You cannot change your own role');
	await db.update(user).set({ role }).where(eq(user.id, id));
	void listUsers().refresh();
});

/** Deletes a login with its mail accounts and cached mail. Mail on the servers stays. */
export const deleteUser = form(v.object({ id: v.string() }), async ({ id }) => {
	const me = requireAdmin();
	if (id === me.id) invalid('You cannot delete yourself');

	const accounts = await db
		.select({ id: mailAccount.id })
		.from(mailAccount)
		.where(eq(mailAccount.userId, id));
	const accountIds = accounts.map((a) => a.id);
	for (const accountId of accountIds) {
		stopSync(accountId);
		closeOps(accountId);
	}
	// sessions, mail accounts and sent invites go with the user (cascade)
	await db.delete(user).where(eq(user.id, id));
	if (accountIds.length) await cache.delete(folder).where(inArray(folder.accountId, accountIds));
	void listUsers().refresh();
});

/** For locked out users: removes their authenticator app and recovery codes and signs them out. */
export const resetUserMfa = form(v.object({ id: v.string() }), async ({ id }) => {
	const me = requireAdmin();
	if (id === me.id) invalid('Turn off your own two-factor auth in the settings');
	await removeTotp(id);
	await db.delete(session).where(eq(session.userId, id));
	void listUsers().refresh();
});
