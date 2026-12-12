import * as v from 'valibot';
import { eq } from 'drizzle-orm';
import { command } from '$app/server';
import { db } from '#lib/server/db/app/index.js';
import { user } from '#lib/server/db/app/schema.js';
import { requireUserOr401 } from '#lib/server/auth.js';
import { SCHEME_IDS, THEMES } from '#lib/theme.js';
import { getMe } from './auth.remote.js';

/** Saves the user's light / dark choice and color scheme, for every device they use. */
export const setAppearance = command(
	v.object({ theme: v.picklist(THEMES), scheme: v.picklist(SCHEME_IDS) }),
	async ({ theme, scheme }) => {
		const me = requireUserOr401();
		await db.update(user).set({ theme, scheme }).where(eq(user.id, me.id));
		// getMe returns the user the hook loaded before this change: update it, then send it
		// back with this response, or the settings card falls back to the old values
		Object.assign(me, { theme, scheme });
		await getMe().refresh();
	}
);
