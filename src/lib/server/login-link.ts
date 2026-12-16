/**
 * Sign-in links ("magic links"). The link carries a random token; only its hash is stored. A link
 * works once and expires after 15 minutes.
 */
import { and, eq, gt, lt } from 'drizzle-orm';
import { db } from './db/app';
import { loginToken, user } from './db/app/schema';
import { endSessions, hashToken, newToken } from './auth';
import { mailEmailChanged, mailSecret, mailServer } from './notify';
import { appOrigin } from './origin';
import { Throttle, penalty } from './throttle';

const TTL = 15 * 60_000;

/** 5 links per address in a row block it for 15 minutes (no mail bombing). */
const requestThrottle = new Throttle(5, 15 * 60_000);

/**
 * Sends a sign-in link to the user with this email address. Answers the same when there is no
 * such user, so nobody can probe for logins: `via` depends only on the settings. Returns how the
 * link was delivered, or minutes to wait.
 */
export async function sendLoginLink(email: string, next: string) {
	const wait = requestThrottle.attempt(email);
	if (wait > 0) return { wait, via: null };
	const [server, [found]] = await Promise.all([
		mailServer(),
		db.select().from(user).where(eq(user.email, email))
	]);
	const via = server ? ('email' as const) : ('log' as const);
	if (!found) return { wait: 0, via };

	const token = newToken();
	await db.insert(loginToken).values({
		id: hashToken(token),
		userId: found.id,
		next,
		expiresAt: new Date(Date.now() + TTL)
	});
	const origin = appOrigin();
	const link = `${origin}/login/link?token=${token}`;

	// not awaited: a slow mail server would tell which addresses have a login
	void mailSecret(
		found,
		'Your sign-in link',
		`open this link to sign in to Postis:\n\n${link}\n\nIt works once and expires in 15 minutes. For a new one, go to ${origin}/login. If you did not ask for it, ignore this email.`,
		`Sign-in link for ${found.email} (valid 15 min): ${link}`,
		server
	);
	return { wait: 0, via };
}

/** Removes links nobody can use anymore. */
export async function deleteExpiredLoginLinks() {
	await db.delete(loginToken).where(lt(loginToken.expiresAt, new Date()));
}

/** Ends all access of a user: their sessions (except `keepSessionId`) and unused links. */
export async function signOutEverywhere(userId: string, keepSessionId = '') {
	await Promise.all([
		endSessions(userId, keepSessionId),
		db.delete(loginToken).where(eq(loginToken.userId, userId))
	]);
}

/**
 * Points a user's sign-in links to a new address: signs them out everywhere (except
 * `keepSessionId`) and tells the old address.
 */
export async function setUserEmail(
	old: { id: string; email: string; name: string },
	email: string,
	keepSessionId = ''
) {
	await Promise.all([
		db.update(user).set({ email }).where(eq(user.id, old.id)),
		signOutEverywhere(old.id, keepSessionId)
	]);
	void mailEmailChanged(old, email);
}

/** Uses up a sign-in link. Returns the user and where to go, or null (after the penalty). */
export async function redeemLoginLink(token: string) {
	const [row] = await db
		.delete(loginToken)
		.where(and(eq(loginToken.id, hashToken(token)), gt(loginToken.expiresAt, new Date())))
		.returning();
	if (!row) await penalty();
	return row ? { userId: row.userId, next: row.next } : null;
}
