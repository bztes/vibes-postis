// Small text helpers shared by reading (parse) and writing (markdown) mail.

export const escapeHtml = (s: string) =>
	s.replace(
		/[&<>"']/g,
		(c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
	);

const ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' '
};

/** Named (the common ones) and numeric HTML entities as characters. */
export const decodeEntities = (s: string) =>
	s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => {
		if (e[0] === '#') {
			const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1));
			return Number.isFinite(code) ? String.fromCodePoint(code) : m;
		}
		return ENTITIES[e.toLowerCase()] ?? m;
	});

/** `string` or bytes, as postal-mime gives part contents. */
export const decodeContent = (c: string | ArrayBuffer | Uint8Array) =>
	typeof c === 'string' ? c : new TextDecoder().decode(c);
