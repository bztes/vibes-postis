import { redirect } from '@sveltejs/kit';
import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { building } from '$app/env';
import { runMigrations } from '#lib/server/db/app/index.js';
import { prepareCache } from '#lib/server/db/cache/index.js';
import {
	deleteExpiredSessions,
	SESSION_COOKIE,
	validateSession,
	withNext
} from '#lib/server/auth.js';
import { deleteExpiredLoginLinks } from '#lib/server/login-link.js';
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
			Promise.all([deleteExpiredSessions(), deleteExpiredLoginLinks()]).catch((e) =>
				console.error('Session cleanup failed:', e)
			)
		]);
	void prune();
	setInterval(() => void prune(), 60 * 60 * 1000).unref();
};

/** Pages anyone may open. */
const PUBLIC = ['/login/link', '/health'];
/** Pages for signed-out visitors; signed-in users are sent home. */
const GUEST_ONLY = ['/login'];

export const handle: Handle = async ({ event, resolve }) => {
	const current = await validateSession(event.cookies.get(SESSION_COOKIE));
	const user = current?.user ?? null;
	event.locals.user = user;
	event.locals.session = current?.session ?? null;

	// pages only: remote functions check the login themselves
	const path = event.url.pathname;
	if (
		event.request.method === 'GET' &&
		!event.isRemoteRequest &&
		!path.startsWith('/_app') &&
		!PUBLIC.includes(path)
	) {
		const guestOnly = GUEST_ONLY.includes(path);
		if (user) {
			if (guestOnly) redirect(303, '/');
		} else if (!guestOnly && !event.isDataRequest) {
			// come back here after signing in
			const isPage = !!event.request.headers.get('accept')?.includes('text/html');
			if (isPage) redirect(303, withNext('/login', path + event.url.search));
		}
	}
	// theme and color scheme are in place before the first paint (see app.html)
	const { theme, scheme } = user ?? APPEARANCE_DEFAULTS;
	return resolve(event, {
		transformPageChunk: ({ html }) =>
			html.replace('%app.theme%', theme).replace('%app.scheme%', scheme)
	});
};

export const handleError: HandleServerError = ({ kind, error }) => {
	if (kind === 'unknown') console.error(error);
	if (kind === 'validation') return { message: 'Invalid request' };
};
