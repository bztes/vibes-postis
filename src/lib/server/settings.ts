// Instance-wide settings (admin only), stored in the `setting` table.
import { eq } from 'drizzle-orm';
import { db } from './db/app';
import { setting } from './db/app/schema';

/** Mail server for Postis's own emails (sign-in links, confirmation codes). */
export interface SmtpSettings {
	host: string;
	port: number;
	/** TLS from the start (port 465); otherwise STARTTLS (port 587). */
	secure: boolean;
	username?: string;
	/** AES-256-GCM with APP_SECRET, see server/secret.ts */
	passwordEnc?: string;
	from: string;
}

const defaults = {
	/** anyone may create a login on the sign-in page */
	signupOpen: false,
	/** none: sign-in links and confirmation codes go to the server log */
	smtp: null as SmtpSettings | null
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
