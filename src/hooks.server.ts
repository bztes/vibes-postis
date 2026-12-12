import { redirect } from '@sveltejs/kit';
import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { building } from '$app/env';
import { runMigrations } from '#lib/server/db/app/index.js';
import { prepareCache } from '#lib/server/db/cache/index.js';
import { SESSION_COOKIE, STAGE_PATHS, stageRoute, validateSession } from '#lib/server/auth.js';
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
			pruneUploads().catch((e) => console.error('Pruning old uploads failed:', e))
		]);
	void prune();
	setInterval(() => void prune(), 60 * 60 * 1000).unref();
};

export const handle: Handle = async ({ event, resolve }) => {
	const current = await validateSession(event.cookies.get(SESSION_COOKIE));
	event.locals.session = current;
	event.locals.user = current?.stage === 'full' ? current.user : null;

	// remote functions check the login themselves; this routes page loads
	const path = event.url.pathname;
	if (!event.isRemoteRequest && !path.startsWith('/_app') && path !== '/health') {
		const pendingRoute = stageRoute(current?.stage);
		const isPage =
			event.request.method === 'GET' &&
			!event.isDataRequest &&
			!!event.request.headers.get('accept')?.includes('text/html');
		if (pendingRoute) {
			// unfinished login: only its own page
			if (path !== pendingRoute) redirect(303, pendingRoute);
		} else if (STAGE_PATHS.includes(path)) {
			redirect(303, event.locals.user ? '/' : '/login');
		} else if (!event.locals.user && isPage && path !== '/login') {
			// come back here after signing in
			const back = path + event.url.search;
			redirect(303, back === '/' ? '/login' : `/login?to=${encodeURIComponent(back)}`);
		}
	}
	// theme and color scheme are in place before the first paint (see app.html)
	const { theme, scheme } = current?.user ?? APPEARANCE_DEFAULTS;
	return resolve(event, {
		transformPageChunk: ({ html }) =>
			html.replace('%app.theme%', theme).replace('%app.scheme%', scheme)
	});
};

export const handleError: HandleServerError = ({ kind, error }) => {
	if (kind === 'unknown') console.error(error);
	if (kind === 'validation') return { message: 'Invalid request' };
};
