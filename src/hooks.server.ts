import {
	sequence,
	type Handle,
	type HandleServerError,
	type ServerInit
} from '@sveltejs/kit/hooks';
import { building } from '$app/env';
import { runMigrations } from '#lib/server/db/app/index.js';
import { prepareCache } from '#lib/server/db/cache/index.js';
import { auth } from '#lib/server/auth.js';
import { pruneBlobs } from '#lib/server/blobs.js';
import { startAllSyncs } from '#lib/server/mail/sync.js';
import { pruneUploads } from '#lib/server/uploads.js';
import { APPEARANCE_DEFAULTS } from '#lib/theme.js';

export const init: ServerInit = async () => {
	if (building) return;

	await runMigrations();
	await prepareCache();
	await startAllSyncs();

	const prune = () =>
		Promise.all([
			pruneBlobs().catch((e) => console.error('Pruning the message cache failed:', e)),
			pruneUploads().catch((e) => console.error('Pruning old uploads failed:', e)),
			auth.cleanup().catch((e) => console.error('Session cleanup failed:', e))
		]);
	void prune();
	setInterval(() => void prune(), 60 * 60 * 1000).unref();
};

/** Signs in from the session cookie; signed-out visitors go to /login and back afterwards. */
const authHandle = auth.handle({ public: ['/login/link', '/health'] });

/** Theme and color scheme are in place before the first paint (see app.html). */
const appearance: Handle = ({ event, resolve }) => {
	const { theme, scheme } = event.locals.user ?? APPEARANCE_DEFAULTS;
	return resolve(event, {
		transformPageChunk: ({ html }) =>
			html.replace('%app.theme%', theme).replace('%app.scheme%', scheme)
	});
};

export const handle = sequence(authHandle, appearance);

export const handleError: HandleServerError = ({ kind, error }) => {
	if (kind === 'unknown') console.error(error);
	if (kind === 'validation') return { message: 'Invalid request' };
};
