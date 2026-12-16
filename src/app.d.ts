// See https://svelte.dev/docs/kit/types#app.d.ts
import type { CurrentSession, SessionUser } from '#lib/server/auth.js';

declare global {
	namespace App {
		interface Locals {
			/** the signed-in user, if any */
			user: SessionUser | null;
			/** the session cookie's session, if valid */
			session: CurrentSession | null;
		}
	}
}

export {};
