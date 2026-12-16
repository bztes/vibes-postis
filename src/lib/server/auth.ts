/**
 * Logins and sessions, through @bztes/vibes-pwdless: no passwords, users sign in with a passkey or
 * an emailed sign-in link. The first user becomes admin.
 */
import { error } from '@sveltejs/kit';
import { and, count, eq, ne } from 'drizzle-orm';
import { getRequestEvent } from '$app/server';
import { ORIGIN } from '$app/env/private';
import { createAuth, normalizeEmail } from '@bztes/vibes-pwdless/server';
import { drizzleStore } from '@bztes/vibes-pwdless/server/drizzle';
import { db } from './db/app';
import { credential, loginToken, session, user } from './db/app/schema';
import { mailSecret, mailServer } from './notify';
import { getSetting } from './settings';

const sessionUser = {
	id: user.id,
	email: user.email,
	name: user.name,
	role: user.role,
	theme: user.theme,
	scheme: user.scheme
};

async function findUser(where: ReturnType<typeof eq>) {
	const [row] = await db.select(sessionUser).from(user).where(where);
	return row ?? null;
}

export const auth = createAuth({
	appName: 'Postis',
	getRequestEvent,
	// sign-in links and passkeys: never from the Host header (ORIGIN is required outside dev)
	origin: () => ORIGIN ?? getRequestEvent().url.origin,
	store: drizzleStore(db, { session, loginToken, credential }),
	users: {
		byId: (id) => findUser(eq(user.id, id)),
		find: (email) => findUser(eq(user.email, email)),
		normalize: normalizeEmail,
		passkeyName: (u) => ({ name: u.email, displayName: u.name || u.email })
	},
	sender: {
		channel: async () => ((await mailServer()) ? 'email' : 'log'),
		// no lib sign-up (`users.create`): always a user
		send: (to, { subject, text, log }) => mailSecret(to as SessionUser, subject, text, log)
	}
});

export type SessionUser = NonNullable<Awaited<ReturnType<typeof findUser>>>;

export async function userCount() {
	const [row] = await db.select({ n: count() }).from(user);
	return row.n;
}

/**
 * Who may create a login: anyone in `setup` (no user yet; the first becomes admin) and `open`
 * (an admin allows sign-ups), nobody in `closed`.
 */
export async function signupMode() {
	if ((await userCount()) === 0) return 'setup' as const;
	return (await getSetting('signupOpen')) ? ('open' as const) : ('closed' as const);
}

/** True when no other user has this address. */
export async function emailFree(address: string, exceptUserId = '') {
	const [taken] = await db
		.select({ id: user.id })
		.from(user)
		.where(and(eq(user.email, address), ne(user.id, exceptUserId)));
	return !taken;
}

/** Adds a user. The first one is always an admin. */
export async function createUser(input: { email: string; name: string; role?: 'admin' | 'user' }) {
	const first = (await userCount()) === 0;
	const [row] = await db
		.insert(user)
		.values({ ...input, role: first ? 'admin' : (input.role ?? 'user') })
		.returning();
	return row;
}

/** For queries/forms: redirect to /login when not logged in. */
export const requireUser = () => auth.requireUser();

/** For commands and live queries (which cannot redirect). */
export const requireUserOr401 = () => auth.requireUserOr401();

/** For admin-only remote functions. Uses 403 so it also works in commands. */
export function requireAdmin(): SessionUser {
	const me = auth.requireUserOr401();
	if (me.role !== 'admin') error(403, 'Only admins can do this');
	return me;
}
