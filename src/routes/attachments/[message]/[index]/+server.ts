// Serves one attachment of a message. Anything that could run script (HTML,
// SVG, …) is only offered as a download, and every response is sandboxed, so
// an attachment can never act as this origin.
import { error } from '@sveltejs/kit';
import { requireUserOr401 } from '#lib/server/auth.js';
import { ownedMessage } from '#lib/server/mail/access.js';
import { messageSource } from '#lib/server/mail/ops.js';
import { parseAttachment } from '#lib/server/mail/parse.js';
import type { RequestHandler } from './$types';

const SAFE_INLINE =
	/^(image\/(png|jpe?g|gif|webp|avif|bmp)|application\/pdf|text\/plain|audio\/.+|video\/.+)$/;

export const GET: RequestHandler = async ({ params, url }) => {
	const me = requireUserOr401();
	const id = Number(params.message);
	const index = Number(params.index);
	if (!Number.isInteger(id) || !Number.isInteger(index)) error(404);

	const { message, folder, account } = await ownedMessage(me.id, id);
	const raw = await messageSource(account, folder, message);
	const a = await parseAttachment(raw, index);
	if (!a) error(404, 'Attachment not found');

	const inline = !url.searchParams.has('download') && SAFE_INLINE.test(a.mimeType);
	const name = encodeURIComponent(a.filename);
	return new Response(a.content, {
		headers: {
			'Content-Type': inline ? a.mimeType : 'application/octet-stream',
			'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${name}`,
			'Content-Security-Policy':
				"sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'",
			'X-Content-Type-Options': 'nosniff',
			'Cache-Control': 'private, max-age=86400'
		}
	});
};
