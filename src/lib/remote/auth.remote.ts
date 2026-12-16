import * as v from 'valibot';
import { error, invalid, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { command, form, query } from '$app/server';
import { db } from '#lib/server/db/app/index.js';
import { user } from '#lib/server/db/app/schema.js';
import {
	createUser,
	currentSessionId,
	destroySession,
	emailFree,
	isRecentlyVerified,
	markVerified,
	requireUser,
	requireUserOr401,
	safeNext,
	signupMode as currentSignupMode,
	startLogin
} from '#lib/server/auth.js';
import { checkConfirmCode, mailConfirmCode } from '#lib/server/confirm-code.js';
import { redeemLoginLink, sendLoginLink, setUserEmail } from '#lib/server/login-link.js';
import { email, name } from '#lib/schemas.js';

export const getMe = query(() => requireUser());

/** What the login page offers: `setup`, `open` or `closed` (see `signupMode` in server/auth). */
export const signupMode = query(currentSignupMode);

const tooMany = (wait: number) => `Too many sign-in links. Try again in ${wait} min.`;

/** Sends a sign-in link to an email address. */
export const requestLoginLink = form(
	v.object({ email, to: v.optional(v.string()) }),
	async (data) => {
		const { wait, via } = await sendLoginLink(data.email, safeNext(data.to));
		if (wait > 0) invalid(tooMany(wait));
		return { via };
	}
);

/** Second step of a sign-in link: the button on /login/link (mail scanners only GET it). */
export const useLoginLink = form(v.object({ token: v.string() }), async ({ token }) => {
	const found = await redeemLoginLink(token);
	if (!found) invalid('This link is used up or expired. Ask for a new one.');
	await startLogin(found.userId);
	redirect(303, safeNext(found.next));
});

/**
 * Creates a login. The first one (the admin) is signed in right away, to add a passkey. Later
 * ones (open sign-up) get a sign-in link, so the address has to be theirs; an address that
 * already has a login gets one too, so nobody can probe for logins.
 */
export const signup = form(
	v.object({ name, email, to: v.optional(v.string()) }),
	async ({ name, email, to }) => {
		const mode = await currentSignupMode();
		if (mode === 'closed') invalid('Sign-up is closed. Ask an admin to add you.');
		if (mode === 'setup') {
			const created = await createUser({ email, name });
			console.log(`Created admin ${email}`);
			await startLogin(created.id);
			redirect(303, '/settings');
		}
		if (await emailFree(email)) await createUser({ email, name });
		const { wait, via } = await sendLoginLink(email, safeNext(to));
		if (wait > 0) invalid(tooMany(wait));
		return { via };
	}
);

export const logout = form(async () => {
	await destroySession();
	redirect(303, '/login');
});

/** "Confirm it's you" by email: sends a 6-digit code. */
export const sendConfirmCode = command(async () => {
	const { wait, via } = await mailConfirmCode(requireUserOr401());
	if (wait > 0) error(429, `Too many codes. Try again in ${wait} min.`);
	return { via };
});

export const confirmWithCode = command(v.string(), async (code) => {
	requireUserOr401();
	if (!(await checkConfirmCode(code))) error(400, 'Wrong or expired code');
	await markVerified();
});

/**
 * Your name and email. A new email needs a recent sign-in or confirmation (code to the old
 * address or a passkey), so a stolen session can't redirect the sign-in links.
 */
export const updateAccount = form(v.object({ name, email }), async (data, issue) => {
	const me = requireUser();
	const emailChanged = data.email !== me.email;
	if (emailChanged) {
		if (!(await emailFree(data.email, me.id))) invalid(issue.email('Another login has this email'));
		if (!isRecentlyVerified()) return { confirm: true };
	}
	if (data.name !== me.name)
		await db.update(user).set({ name: data.name }).where(eq(user.id, me.id));
	if (emailChanged) await setUserEmail({ ...me }, data.email, currentSessionId() ?? '');
	// getMe returns the user the hook loaded before this change
	Object.assign(me, data);
	await getMe().refresh();
	return { saved: true, emailChanged };
});
