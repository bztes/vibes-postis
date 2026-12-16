// Serves one attachment of a message. Anything that could run script (HTML,
// SVG, …) is only offered as a download, and every response but a PDF is sandboxed, so
// an attachment can never act as this origin.
import { error } from '@sveltejs/kit';
import { requireUserOr401 } from '#lib/server/auth.js';
import { ownedMessage } from '#lib/server/mail/access.js';
import { messageSource } from '#lib/server/mail/ops.js';
import { parseAttachment } from '#lib/server/mail/parse.js';
import type { RequestHandler } from './$types';

const SAFE_INLINE =
	/^(image\/(png|jpe?g|gif|webp|avif|bmp)|application\/pdf|text\/plain|audio\/.+|video\/.+)$/;

// Senders often label attachments generically, so fall back to the extension.
const BY_EXTENSION: Record<string, string> = {
	pdf: 'application/pdf',
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
	avif: 'image/avif',
	bmp: 'image/bmp',
	txt: 'text/plain',
	mp3: 'audio/mpeg',
	wav: 'audio/wav',
	ogg: 'audio/ogg',
	mp4: 'video/mp4',
	webm: 'video/webm'
};

function inlineType(mimeType: string, filename: string): string | undefined {
	let type = mimeType.split(';')[0].trim().toLowerCase();
	if (type === 'application/octet-stream' || !type) {
		type = BY_EXTENSION[filename.split('.').pop()?.toLowerCase() ?? ''] ?? '';
	}
	return SAFE_INLINE.test(type) ? type : undefined;
}

export const GET: RequestHandler = async ({ params, url }) => {
	const me = requireUserOr401();
	const id = Number(params.message);
	const index = Number(params.index);
	if (!Number.isInteger(id) || !Number.isInteger(index)) error(404);

	const { message, folder, account } = await ownedMessage(me.id, id);
	const raw = await messageSource(account, folder, message);
	const a = await parseAttachment(raw, index);
	if (!a) error(404, 'Attachment not found');

	const type = url.searchParams.has('download') ? undefined : inlineType(a.mimeType, a.filename);
	const name = encodeURIComponent(a.filename);
	return new Response(a.content, {
		headers: {
			'Content-Type': type ?? 'application/octet-stream',
			'Content-Disposition': `${type ? 'inline' : 'attachment'}; filename*=UTF-8''${name}`,
			// Browsers download a sandboxed PDF instead of showing it.
			'Content-Security-Policy': `${type === 'application/pdf' ? '' : 'sandbox; '}default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'`,
			'X-Content-Type-Options': 'nosniff',
			'Cache-Control': 'private, max-age=86400'
		}
	});
};
