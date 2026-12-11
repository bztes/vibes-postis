// Filters and vacation reply of a mail account, stored on its server as Sieve.
import * as v from 'valibot';
import { error } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { command, query } from '$app/server';
import { cache } from '#lib/server/db/cache/index.js';
import { folder } from '#lib/server/db/cache/schema.js';
import { requireUserOr401 } from '#lib/server/auth.js';
import { ownedAccount } from '#lib/server/mail/access.js';
import { readRules, SieveError, writeRules } from '#lib/server/mail/sieve.js';
import { rulesSchema } from '#lib/filters.js';

export const getFilters = query(v.string(), async (accountId) => {
	const me = requireUserOr401();
	const account = await ownedAccount(me.id, accountId);
	const folders = await cache
		.select({ path: folder.path, name: folder.name, specialUse: folder.specialUse })
		.from(folder)
		.where(and(eq(folder.accountId, account.id), eq(folder.selectable, true)))
		.orderBy(folder.path);
	try {
		return {
			ok: true as const,
			account: { id: account.id, email: account.email },
			folders,
			...(await readRules(account))
		};
	} catch (e) {
		if (!(e instanceof SieveError)) throw e;
		return {
			ok: false as const,
			account: { id: account.id, email: account.email },
			error: e.message
		};
	}
});

export const saveFilters = command(
	v.object({ accountId: v.string(), rules: rulesSchema }),
	async ({ accountId, rules }) => {
		const me = requireUserOr401();
		const account = await ownedAccount(me.id, accountId);
		try {
			await writeRules(account, rules);
		} catch (e) {
			if (e instanceof SieveError) error(502, e.message);
			throw e;
		}
		void getFilters(accountId).refresh();
	}
);
