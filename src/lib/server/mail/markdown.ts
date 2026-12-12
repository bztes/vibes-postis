// Mail is written as Markdown. Sending turns it into the HTML and plain-text
// parts; the Markdown itself goes along as a text/markdown part so Postis can
// open the message for editing again. Replies quote plain text as Markdown.
import { Marked, type RendererObject, type Tokens } from 'marked';
import { MARKDOWN_OPTIONS, escapeLineStart } from '../../markdown';
import { decodeEntities, escapeHtml } from './text';

const safeHref = (href: string) => /^(https?:|mailto:|tel:)/i.test(href.trim());

// Mail apps ignore most CSS, so the few styles are inline on the tags.
const STYLES: Record<string, string> = {
	blockquote: 'margin:0 0 0 0.8ex;border-left:2px solid #ccc;padding-left:1ex;color:#555',
	pre: 'background:#f4f4f5;padding:8px 10px;border-radius:4px;overflow-x:auto;font-size:13px',
	code: 'font-family:ui-monospace,Menlo,Consolas,monospace;background:#f4f4f5;padding:0 3px;border-radius:3px',
	table: 'border-collapse:collapse',
	th: 'border:1px solid #ccc;padding:4px 8px',
	td: 'border:1px solid #ccc;padding:4px 8px',
	p: 'margin:0 0 1em',
	h1: 'margin:0 0 0.5em;font-size:1.5em',
	h2: 'margin:0 0 0.5em;font-size:1.3em',
	h3: 'margin:0 0 0.5em;font-size:1.15em'
};

const STYLED = new RegExp(`<(${Object.keys(STYLES).join('|')})(?=[\\s>])`, 'g');

const html = new Marked(MARKDOWN_OPTIONS, {
	renderer: {
		// raw HTML in the Markdown is shown as text, never passed on
		html: ({ text }) => escapeHtml(text),
		link({ href, tokens }) {
			const text = this.parser.parseInline(tokens);
			return safeHref(href) ? `<a href="${escapeHtml(href)}">${text}</a>` : text;
		},
		image: ({ href, text }) =>
			safeHref(href) ? `<a href="${escapeHtml(href)}">${escapeHtml(text || href)}</a>` : ''
	}
});

/** The text/html part: rendered Markdown with inline styles. */
export function markdownToHtml(markdown: string) {
	const body = html
		.parse(markdown, { async: false })
		.replace(STYLED, (tag, name: string) => `${tag} style="${STYLES[name]}"`);
	return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><div style="font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.5">${body}</div></body></html>`;
}

const block = (s: string) => `${s.replace(/\n+$/, '')}\n\n`;
const quoteLines = (s: string) =>
	s
		.split('\n')
		.map((l) => (l ? `> ${l}` : '>'))
		.join('\n');

const textRenderer: RendererObject<string, string> = {
	space: () => '',
	code: ({ text }) => block(text),
	blockquote({ tokens }) {
		return block(quoteLines(this.parser.parse(tokens).trim()));
	},
	html: ({ text }) => text,
	heading({ tokens }) {
		return block(this.parser.parseInline(tokens));
	},
	hr: () => block('---'),
	list(token: Tokens.List) {
		const start = typeof token.start === 'number' ? token.start : 1;
		const items = token.items.map((item, i) => {
			const marker = token.ordered ? `${start + i}. ` : '- ';
			const check = item.task ? (item.checked ? '[x] ' : '[ ] ') : '';
			// a tight item's text has no line break of its own before a nested list
			const body = item.tokens
				.map((t) => this.parser.parse([t]).trim())
				.filter(Boolean)
				.join(token.loose ? '\n\n' : '\n');
			const pad = ' '.repeat(marker.length);
			return (
				marker +
				check +
				body
					.split('\n')
					.map((l, j) => (j && l ? pad + l : l))
					.join('\n')
			);
		});
		return block(items.join(token.loose ? '\n\n' : '\n'));
	},
	checkbox: () => '',
	paragraph({ tokens }) {
		return block(this.parser.parseInline(tokens));
	},
	table(token: Tokens.Table) {
		const row = (cells: Tokens.TableCell[]) =>
			cells.map((c) => this.parser.parseInline(c.tokens)).join(' | ');
		return block([row(token.header), ...token.rows.map(row)].join('\n'));
	},
	strong({ tokens }) {
		return this.parser.parseInline(tokens);
	},
	em({ tokens }) {
		return this.parser.parseInline(tokens);
	},
	del({ tokens }) {
		return this.parser.parseInline(tokens);
	},
	codespan: ({ text }) => decodeEntities(text),
	br: () => '\n',
	link({ href, tokens }) {
		const text = this.parser.parseInline(tokens);
		const bare = href.replace(/^mailto:/i, '');
		return text === href || text === bare ? text : `${text} <${bare}>`;
	},
	image: ({ href, text }) => (text ? `${text} <${href}>` : href),
	text(token) {
		return 'tokens' in token && token.tokens
			? this.parser.parseInline(token.tokens)
			: decodeEntities(token.text);
	}
};

const text = new Marked(MARKDOWN_OPTIONS, { renderer: textRenderer });

/** The text/plain part: the Markdown with its formatting taken out. */
export function markdownToText(markdown: string) {
	return text
		.parse(markdown, { async: false })
		.replace(/[ \t]+\n/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

const URL = /\b(?:https?:\/\/|mailto:)[^\s<>"']+[^\s<>"'.,;:!?)\]]/g;

const escapeChars = (s: string) => s.replace(/[\\`*_[\]<>&~|]/g, '\\$&');

/** One line of plain text as Markdown that shows exactly that text. */
function escapeLine(line: string) {
	let out = '';
	let last = 0;
	// URLs stay as they are so they are still recognised as links
	for (const m of line.matchAll(URL)) {
		out += escapeChars(line.slice(last, m.index)) + m[0];
		last = m.index + m[0].length;
	}
	return escapeLineStart(out + escapeChars(line.slice(last)));
}

/**
 * Plain text as Markdown: special characters escaped, `>` quoting kept as
 * nested quotes. Used for replies, forwards and drafts written elsewhere.
 */
export function textToMarkdown(text: string) {
	const out: string[] = [];
	let prevDepth = 0;
	for (const raw of text.replace(/\r\n?/g, '\n').trimEnd().split('\n')) {
		const m = raw.match(/^((?:> ?)*)(.*)$/)!;
		const depth = (m[1].match(/>/g) ?? []).length;
		const quote = '> '.repeat(depth);
		// a change of depth needs a break, or the line joins the paragraph above
		if (depth !== prevDepth && out.length && out.at(-1)!.trim().replace(/>/g, '').trim())
			out.push('> '.repeat(Math.min(depth, prevDepth)).trimEnd());
		out.push((quote + escapeLine(m[2])).trimEnd());
		prevDepth = depth;
	}
	return out.join('\n');
}

/** Plain text as a Markdown quote, for replies. */
export const quoteMarkdown = (text: string) => quoteLines(textToMarkdown(text));
