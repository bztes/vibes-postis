// Admin only: users and whether anyone may sign up.
import * as v from 'valibot';
import { error, invalid } from '@sveltejs/kit';
import { asc, eq, inArray } from 'drizzle-orm';
import { command, form, query } from '$app/server';
import { db } from '#lib/server/db/app/index.js';
import { mailAccount, user } from '#lib/server/db/app/schema.js';
import { cache } from '#lib/server/db/cache/index.js';
import { folder } from '#lib/server/db/cache/schema.js';
import { createUser, emailFree, requireAdmin } from '#lib/server/auth.js';
import { sendLoginLink, setUserEmail, signOutEverywhere } from '#lib/server/login-link.js';
import { passkeyCounts, removeAllPasskeys } from '#lib/server/passkey.js';
import { getSetting, setSetting } from '#lib/server/settings.js';
import { closeOps } from '#lib/server/mail/ops.js';
import { stopSync } from '#lib/server/mail/sync.js';
import { email, name } from '#lib/schemas.js';

const role = v.picklist(['admin', 'user']);

export const listUsers = query(async () => {
	requireAdmin();
	const [rows, passkeys] = await Promise.all([
		db
			.select({ id: user.id, email: user.email, name: user.name, role: user.role })
			.from(user)
			.orderBy(asc(user.createdAt)),
		passkeyCounts()
	]);
	return rows.map((r) => ({ ...r, passkeys: passkeys.get(r.id) ?? 0 }));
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

/** Adds a login and sends it a sign-in link; afterwards they add a passkey. */
export const addUser = form(v.object({ email, name, role }), async (data, issue) => {
	requireAdmin();
	if (!(await emailFree(data.email))) invalid(issue.email('This email already has a login'));
	await createUser(data);
	void listUsers().refresh();
	const { via } = await sendLoginLink(data.email, '/settings');
	return { email: data.email, via };
});

/** Where a user's sign-in links go. Signs them out everywhere and tells the old address. */
export const setEmail = form(v.object({ id: v.string(), email }), async ({ id, email }, issue) => {
	const me = requireAdmin();
	if (id === me.id) invalid('Change your own email under Settings');
	const [old] = await db
		.select({ id: user.id, email: user.email, name: user.name })
		.from(user)
		.where(eq(user.id, id));
	if (!old) invalid('No such user');
	if (old.email === email) return;
	if (!(await emailFree(email, id))) invalid(issue.email('This email already has a login'));
	await setUserEmail(old, email);
	void listUsers().refresh();
});

/** For users who lost their devices: removes all their passkeys and signs them out. */
export const resetPasskeys = form(v.object({ id: v.string() }), async ({ id }) => {
	const me = requireAdmin();
	if (id === me.id) invalid('Remove your own passkeys under Settings');
	await Promise.all([removeAllPasskeys(id), signOutEverywhere(id)]);
	void listUsers().refresh();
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
	// sessions, sign-in links, passkeys and mail accounts go with the user (cascade)
	await db.delete(user).where(eq(user.id, id));
	if (accountIds.length) await cache.delete(folder).where(inArray(folder.accountId, accountIds));
	void listUsers().refresh();
});
