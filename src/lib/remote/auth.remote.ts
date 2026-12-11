import * as v from 'valibot';
import { invalid, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { form, query } from '$app/server';
import { db } from '#lib/server/db/app/index.js';
import { invite, user } from '#lib/server/db/app/schema.js';
import {
	checkLogin,
	destroySession,
	recordMfaFailure,
	requireStage,
	requireUser,
	safeNext,
	sha256,
	startLogin,
	upgradeSession
} from '#lib/server/auth.js';
import { hashPassword } from '#lib/server/password.js';
import { getSetting } from '#lib/server/settings.js';
import { verifySecondFactor } from '#lib/server/totp.js';
import { email as emailSchema, password } from '#lib/schemas.js';

export const getMe = query(() => requireUser());

/**
 * What the login page offers: `setup` until the first user exists (who becomes
 * admin), `open` when an admin allows sign-ups, otherwise `closed`.
 */
export const signupMode = query(async () => {
	const [row] = await db.select({ id: user.id }).from(user).limit(1);
	if (!row) return 'setup' as const;
	return (await getSetting('signupOpen')) ? ('open' as const) : ('closed' as const);
});

/** The invite behind a sign-up link, or null when it is unknown or expired. */
export const getInvite = query(v.string(), async (token) => {
	const [row] = await db
		.select({ email: invite.email, expiresAt: invite.expiresAt })
		.from(invite)
		.where(eq(invite.id, sha256(token)));
	if (!row || row.expiresAt.getTime() < Date.now()) return null;
	return { email: row.email };
});

/**
 * Creates a login. The very first one is the admin; later ones need open
 * sign-up or an invite (which sets the email and role).
 */
export const signup = form(
	v.object({
		email: emailSchema,
		name: v.optional(v.pipe(v.string(), v.trim()), ''),
		_password: password,
		invite: v.optional(v.string(), '')
	}),
	async (data, issue) => {
		const passwordHash = await hashPassword(data._password);
		const signupOpen = await getSetting('signupOpen');
		const result = await db.transaction(async (tx) => {
			let email = data.email;
			let role: 'admin' | 'user' = 'user';
			let inviteId: string | null = null;
			if (data.invite) {
				const [inv] = await tx
					.select()
					.from(invite)
					.where(eq(invite.id, sha256(data.invite)));
				if (!inv || inv.expiresAt.getTime() < Date.now()) return { error: 'invite' } as const;
				inviteId = inv.id;
				email = inv.email;
				role = inv.role;
			} else {
				const [first] = await tx.select({ id: user.id }).from(user).limit(1);
				if (!first) role = 'admin';
				else if (!signupOpen) return { error: 'closed' } as const;
			}
			const [taken] = await tx.select({ id: user.id }).from(user).where(eq(user.email, email));
			if (taken) return { error: 'taken' } as const;
			if (inviteId) await tx.delete(invite).where(eq(invite.id, inviteId));
			const [row] = await tx
				.insert(user)
				.values({ email, name: data.name, role, passwordHash })
				.returning({ id: user.id });
			return { id: row.id, email, role };
		});
		if (result.error === 'invite') invalid('This invite link is no longer valid.');
		if (result.error === 'closed') invalid('Sign-up is closed. Ask an admin for an invite.');
		if (result.error === 'taken') invalid(issue.email('This email already has a login'));

		console.log(`Created ${result.role} ${result.email}`);
		redirect(303, await startLogin(result.id));
	}
);

export const login = form(
	v.object({
		email: v.pipe(v.string(), v.trim(), v.toLowerCase(), v.nonEmpty('Enter your email')),
		_password: v.pipe(v.string(), v.nonEmpty('Enter your password')),
		to: v.optional(v.string())
	}),
	async (data) => {
		const found = await checkLogin(data.email, data._password);
		if (!found) invalid('Wrong email or password');
		redirect(303, await startLogin(found.id, safeNext(data.to)));
	}
);

/** Second login step: TOTP code or recovery code. */
export const verifyLogin = form(
	v.object({ _code: v.string(), to: v.optional(v.string()) }),
	async (data) => {
		const pending = requireStage('mfa');
		if (!(await verifySecondFactor(pending.id, data._code))) {
			if (!(await recordMfaFailure())) redirect(303, '/login');
			invalid('Wrong code');
		}
		await upgradeSession();
		redirect(303, safeNext(data.to));
	}
);

export const logout = form(async () => {
	await destroySession();
	redirect(303, '/login');
});
