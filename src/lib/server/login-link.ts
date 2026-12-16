import { eq } from 'drizzle-orm';
import { db } from './db/app';
import { user } from './db/app/schema';
import { auth } from './auth';
import { mailEmailChanged } from './notify';

/**
 * Points a user's sign-in links to a new address: signs them out everywhere (except
 * `keepSessionId`) and tells the old address.
 */
export async function setUserEmail(
	old: { id: string; email: string; name: string },
	email: string,
	keepSessionId?: string
) {
	await Promise.all([
		db.update(user).set({ email }).where(eq(user.id, old.id)),
		auth.signOutEverywhere(old.id, keepSessionId)
	]);
	void mailEmailChanged(old, email);
}
