// Turns a raw message into what the reader shows. HTML is passed on as-is and
// sanitized in the browser (DOMPurify) before it goes into a sandboxed iframe.
import PostalMime from 'postal-mime';
import type { Address as ParsedAddress, Attachment } from 'postal-mime';
import type { Address } from '../db/cache/schema';

export type AttachmentInfo = {
	index: number;
	filename: string;
	mimeType: string;
	size: number;
	inline: boolean;
};

const flatten = (list: ParsedAddress[] | ParsedAddress | undefined): Address[] =>
	(Array.isArray(list) ? list : list ? [list] : []).flatMap((a) =>
		a.group
			? a.group.map((m) => ({ name: m.name, address: m.address }))
			: [{ name: a.name, address: a.address }]
	);

const escapeHtml = (s: string) =>
	s.replace(
		/[&<>"']/g,
		(c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
	);

/** Plain text as HTML: escaped, links clickable, line breaks kept. */
function textToHtml(text: string) {
	const linked = escapeHtml(text).replace(
		/\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g,
		(url) => `<a href="${url}">${url}</a>`
	);
	return `<div style="white-space: pre-wrap; font-family: inherit">${linked}</div>`;
}

const ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' '
};

/** Rough plain text of an HTML mail, for quoting in replies. */
export function htmlToText(html: string) {
	return html
		.replace(/<(style|script|head|title)[\s\S]*?<\/\1>/gi, '')
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|div|tr|h[1-6]|li|blockquote|table)>/gi, '\n')
		.replace(/<li[^>]*>/gi, '• ')
		.replace(/<[^>]+>/g, '')
		.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => {
			if (e[0] === '#') {
				const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1));
				return Number.isFinite(code) ? String.fromCodePoint(code) : m;
			}
			return ENTITIES[e.toLowerCase()] ?? m;
		})
		.replace(/[ \t]+\n/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

const sizeOf = (a: Attachment) =>
	typeof a.content === 'string' ? a.content.length : a.content.byteLength;

export async function parseMessage(raw: Buffer, attachmentUrl: (index: number) => string) {
	const email = await PostalMime.parse(raw, { attachmentEncoding: 'arraybuffer' });

	let html = email.html ?? (email.text ? textToHtml(email.text) : '');
	const cids = new Map<string, number>();
	email.attachments.forEach((a, i) => {
		if (a.contentId) cids.set(a.contentId.replace(/^<|>$/g, ''), i);
	});
	// inline images: cid:xyz → our attachment URL
	html = html.replace(/cid:([^"'\s)>]+)/gi, (match, id: string) => {
		const i = cids.get(decodeURIComponent(id));
		return i === undefined ? match : attachmentUrl(i);
	});

	const attachments: AttachmentInfo[] = email.attachments.map((a, index) => ({
		index,
		filename: a.filename ?? `attachment-${index + 1}`,
		mimeType: a.mimeType,
		size: sizeOf(a),
		inline: !!a.contentId && !!a.related
	}));

	const header = (name: string) => email.headers.find((h) => h.key === name)?.value ?? null;

	return {
		subject: email.subject ?? '',
		from: flatten(email.from),
		to: flatten(email.to),
		cc: flatten(email.cc),
		bcc: flatten(email.bcc),
		replyTo: flatten(email.replyTo),
		date: email.date ? new Date(email.date) : null,
		/** the Date header as written by the sender, for "On <date>, X wrote:" */
		dateHeader: header('date'),
		messageId: email.messageId ?? null,
		inReplyTo: email.inReplyTo ?? null,
		references: email.references ?? null,
		/** Postis drafts remember which message they forward */
		forwardOf: header('x-postis-forward') ?? header('x-postfack-forward'),
		html,
		text: email.text ?? (email.html ? htmlToText(email.html) : ''),
		attachments: attachments.filter((a) => !a.inline)
	};
}

export async function parseAttachment(raw: Buffer, index: number) {
	const email = await PostalMime.parse(raw, { attachmentEncoding: 'arraybuffer' });
	const a = email.attachments[index];
	if (!a) return null;
	const content =
		typeof a.content === 'string'
			? Buffer.from(a.content)
			: new Uint8Array(a.content as ArrayBuffer);
	return { filename: a.filename ?? `attachment-${index + 1}`, mimeType: a.mimeType, content };
}
