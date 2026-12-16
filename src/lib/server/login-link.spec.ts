import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const smtp = vi.hoisted(() => ({
	configured: true,
	sent: [] as { to: string; text: string }[]
}));

vi.mock('$app/server', () => ({
	getRequestEvent: () => ({ url: new URL('http://postis.test'), cookies: { get: () => undefined } })
}));
vi.mock('./origin', () => ({ appOrigin: () => 'http://postis.test' }));
vi.mock('./notify', () => ({
	mailServer: () => Promise.resolve(smtp.configured ? {} : null),
	mailEmailChanged: async () => {},
	mailSecret: (to: { email: string }, _subject: string, text: string) => {
		smtp.sent.push({ to: to.email, text });
		return Promise.resolve('email');
	}
}));
vi.mock('./throttle', async (orig) => ({
	...(await orig<typeof import('./throttle')>()),
	penalty: async () => {}
}));
vi.mock('./db/app', async () => {
	const { createClient } = await import('@libsql/client');
	const { drizzle } = await import('drizzle-orm/libsql');
	const { migrate } = await import('drizzle-orm/libsql/migrator');
	const schema = await import('./db/app/schema');
	const db = drizzle(createClient({ url: ':memory:' }), { schema });
	await migrate(db, { migrationsFolder: 'drizzle/app' });
	return { db };
});

const { db } = await import('./db/app');
const { user } = await import('./db/app/schema');
const { redeemLoginLink, sendLoginLink, signOutEverywhere } = await import('./login-link');

const tokenOf = (text: string) => new URL(text.match(/http\S+/)![0]).searchParams.get('token')!;
/** waits for the mail that is sent in the background */
const nextMail = () => vi.waitFor(() => smtp.sent.shift() ?? Promise.reject(new Error('no mail')));

let userId: string;
beforeAll(async () => {
	const [u] = await db.insert(user).values({ email: 'ann@example.com' }).returning();
	userId = u.id;
});
beforeEach(() => {
	smtp.configured = true;
	smtp.sent.length = 0;
});

describe('sign-in links', () => {
	it('works once and goes to the requested page', async () => {
		expect(await sendLoginLink('ann@example.com', '/settings')).toEqual({ wait: 0, via: 'email' });
		const token = tokenOf((await nextMail()).text);
		expect(await redeemLoginLink(token)).toEqual({ userId, next: '/settings' });
		expect(await redeemLoginLink(token)).toBeNull();
		expect(await redeemLoginLink('made-up')).toBeNull();
	});

	it('answers the same for unknown addresses', async () => {
		expect(await sendLoginLink('nobody@example.com', '/')).toEqual({ wait: 0, via: 'email' });
		expect(smtp.sent).toHaveLength(0);
		smtp.configured = false;
		expect(await sendLoginLink('nobody@example.com', '/')).toEqual({ wait: 0, via: 'log' });
	});

	it('stops working after signing out everywhere', async () => {
		await sendLoginLink('ann@example.com', '/');
		const token = tokenOf((await nextMail()).text);
		await signOutEverywhere(userId);
		expect(await redeemLoginLink(token)).toBeNull();
	});

	it('blocks an address after too many links', async () => {
		for (let i = 0; i < 5; i++) await sendLoginLink('bob@example.com', '/');
		expect((await sendLoginLink('bob@example.com', '/')).wait).toBeGreaterThan(0);
	});
});
