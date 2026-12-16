import * as v from 'valibot';
import { invalid, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { command, form, query } from '$app/server';
import { createRemotes, safeNext } from '@bztes/vibes-pwdless/server';
import { db } from '#lib/server/db/app/index.js';
import { user } from '#lib/server/db/app/schema.js';
import {
	auth,
	createUser,
	emailFree,
	requireUser,
	signupMode as currentSignupMode
} from '#lib/server/auth.js';
import { setUserEmail } from '#lib/server/login-link.js';
import { email, name } from '#lib/schemas.js';

// sign-in, passkeys and "confirm it's you" (getMe is Postis's own: it never returns null)
export const {
	requestLoginLink,
	useLoginLink,
	logout,
	sendConfirmCode,
	confirmWithCode,
	startPasskeyConfirm,
	finishPasskeyConfirm,
	getPasskeys,
	startPasskeyRegistration,
	finishPasskeyRegistration,
	renamePasskey,
	deletePasskey,
	startPasskeyLogin,
	finishPasskeyLogin
} = createRemotes(auth, { command, form, query });

export const getMe = query(() => requireUser());

/** What the login page offers: `setup`, `open` or `closed` (see `signupMode` in server/auth). */
export const signupMode = query(currentSignupMode);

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
			await auth.startLogin(created);
			redirect(303, '/settings');
		}
		if (await emailFree(email)) await createUser({ email, name });
		const { wait, channel } = await auth.sendLoginLink(email, safeNext(to));
		if (!channel) invalid(auth.messages.tooManyLinks(wait));
		return { channel };
	}
);

/**
 * Your name and email. A new email needs a recent sign-in or confirmation (code to the old
 * address or a passkey), so a stolen session can't redirect the sign-in links.
 */
export const updateAccount = form(v.object({ name, email }), async (data, issue) => {
	const me = requireUser();
	const emailChanged = data.email !== me.email;
	if (emailChanged) {
		if (!(await emailFree(data.email, me.id))) invalid(issue.email('Another login has this email'));
		if (!auth.isRecentlyVerified()) return { confirm: true };
	}
	if (data.name !== me.name)
		await db.update(user).set({ name: data.name }).where(eq(user.id, me.id));
	if (emailChanged) await setUserEmail({ ...me }, data.email, auth.currentSessionId() ?? undefined);
	// getMe returns the user the hook loaded before this change
	Object.assign(me, data);
	await getMe().refresh();
	return { saved: true, emailChanged };
});
