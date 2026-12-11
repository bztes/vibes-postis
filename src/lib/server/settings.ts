// Instance-wide settings (admin only), stored in the `setting` table.
import { eq } from 'drizzle-orm';
import { db } from './db/app';
import { setting } from './db/app/schema';

const defaults = {
	/** anyone may create a login on the sign-in page */
	signupOpen: false
};
export type Settings = typeof defaults;

export async function getSetting<K extends keyof Settings>(key: K): Promise<Settings[K]> {
	const [row] = await db.select().from(setting).where(eq(setting.key, key));
	return row ? (row.value as Settings[K]) : defaults[key];
}

export async function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
	await db
		.insert(setting)
		.values({ key, value })
		.onConflictDoUpdate({ target: setting.key, set: { value } });
}
