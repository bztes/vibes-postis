/**
 * Logins and sessions. No passwords: users sign in with a passkey or an emailed sign-in link
 * (`passkey.ts`, `login-link.ts`). Sessions: a random cookie value, stored as its SHA-256 so a
 * leaked database doesn't leak sessions. The first user becomes admin.
 */
import { createHash, randomBytes } from 'node:crypto';
import { error, redirect } from '@sveltejs/kit';
import { and, count, eq, lt, ne } from 'drizzle-orm';
import { getRequestEvent } from '$app/server';
import { db } from './db/app';
import { session, user, type User } from './db/app/schema';
import { getSetting } from './settings';

export const SESSION_COOKIE = 'session';
const SESSION_TTL = 30 * 24 * 60 * 60 * 1000;
/** Security changes (passkeys, email) need a sign-in or confirmation this recent. */
const VERIFIED_MS = 10 * 60_000;

export type SessionUser = Pick<User, 'id' | 'email' | 'name' | 'role' | 'theme' | 'scheme'>;
/** The signed-in session: its stored id (the cookie's hash) and when the user last proved it's them. */
export type CurrentSession = { id: string; verifiedAt: Date | null };

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

/** Only paths of this app, so `?to=` can't send anyone elsewhere. */
export const safeNext = (to: string | null | undefined) =>
	to && to.startsWith('/') && !to.startsWith('//') && !to.startsWith('/\\') ? to : '/';

/** `path`, carrying `next` along as `?to=` unless that is just the start page. */
export const withNext = (path: string, next: string) =>
	next === '/' ? path : `${path}?to=${encodeURIComponent(next)}`;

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

// --- sessions ---------------------------------------------------------------

function setCookie(token: string, expiresAt: Date) {
	getRequestEvent().cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		expires: expiresAt
	});
}

export const currentSessionId = () => getRequestEvent().locals.session?.id ?? null;

/** Every login method (sign-in link, passkey) ends here once the user is identified. */
export async function startLogin(userId: string) {
	const token = newToken();
	const expiresAt = new Date(Date.now() + SESSION_TTL);
	await db
		.insert(session)
		.values({ id: hashToken(token), userId, expiresAt, verifiedAt: new Date() });
	setCookie(token, expiresAt);
}

/** Resolve the session cookie. Extends sessions that are past half their life. */
export async function validateSession(
	token: string | undefined
): Promise<{ session: CurrentSession; user: SessionUser } | null> {
	if (!token) return null;
	const id = hashToken(token);
	const [row] = await db
		.select({
			expiresAt: session.expiresAt,
			verifiedAt: session.verifiedAt,
			user: {
				id: user.id,
				email: user.email,
				name: user.name,
				role: user.role,
				theme: user.theme,
				scheme: user.scheme
			}
		})
		.from(session)
		.innerJoin(user, eq(user.id, session.userId))
		.where(eq(session.id, id));

	if (!row) return null;
	if (row.expiresAt.getTime() < Date.now()) {
		await db.delete(session).where(eq(session.id, id));
		return null;
	}
	// sliding expiration (the cookie too, or it still ends after the first ttl)
	if (row.expiresAt.getTime() - Date.now() < SESSION_TTL / 2) {
		const expiresAt = new Date(Date.now() + SESSION_TTL);
		await db.update(session).set({ expiresAt }).where(eq(session.id, id));
		setCookie(token, expiresAt);
	}
	return { session: { id, verifiedAt: row.verifiedAt }, user: row.user };
}

export async function deleteExpiredSessions() {
	await db.delete(session).where(lt(session.expiresAt, new Date()));
}

export async function destroySession() {
	const id = currentSessionId();
	if (id) await db.delete(session).where(eq(session.id, id));
	getRequestEvent().cookies.delete(SESSION_COOKIE, { path: '/' });
}

/** Logs the user out on every device, except the session `keepId`. */
export async function endSessions(userId: string, keepId = '') {
	await db.delete(session).where(and(eq(session.userId, userId), ne(session.id, keepId)));
}

/** True when the user signed in or confirmed it's them within the last few minutes. */
export function isRecentlyVerified() {
	const verifiedAt = getRequestEvent().locals.session?.verifiedAt;
	return !!verifiedAt && Date.now() - verifiedAt.getTime() < VERIFIED_MS;
}

/** For security changes: 403 `confirm-required` until the user confirms it's them. */
export function requireRecentlyVerified() {
	if (!isRecentlyVerified()) error(403, 'confirm-required');
}

/** After "confirm it's you" (passkey or emailed code). */
export async function markVerified() {
	const current = getRequestEvent().locals.session;
	if (!current) return;
	current.verifiedAt = new Date();
	await db
		.update(session)
		.set({ verifiedAt: current.verifiedAt })
		.where(eq(session.id, current.id));
}

/** For queries/forms: redirect to /login when not logged in. */
export function requireUser(): SessionUser {
	const { locals } = getRequestEvent();
	if (!locals.user) redirect(303, '/login');
	return locals.user;
}

/** For commands and live queries (which cannot redirect). */
export function requireUserOr401(): SessionUser {
	const { locals } = getRequestEvent();
	if (!locals.user) error(401, 'Not logged in');
	return locals.user;
}

/** For admin-only remote functions. Uses 403 so it also works in commands. */
export function requireAdmin(): SessionUser {
	const me = requireUserOr401();
	if (me.role !== 'admin') error(403, 'Only admins can do this');
	return me;
}
