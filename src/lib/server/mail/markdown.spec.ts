import { describe, expect, it } from 'vitest';
import { Marked } from 'marked';
import { MARKDOWN_OPTIONS } from '../../markdown';
import { markdownToHtml, markdownToText, quoteMarkdown, textToMarkdown } from './markdown';

const render = (md: string) => new Marked(MARKDOWN_OPTIONS).parse(md, { async: false });

describe('markdownToText', () => {
	it('takes formatting out', () => {
		expect(markdownToText('Hi **Ann**, _see_ `a<b` ~~no~~\nnext line')).toBe(
			'Hi Ann, see a<b no\nnext line'
		);
	});

	it('keeps lists, quotes and links readable', () => {
		const md =
			'# Title\n\n- one\n- two\n  1. sub\n\n> quoted\n> more\n\n[site](https://x.org) https://y.org';
		expect(markdownToText(md)).toBe(
			'Title\n\n- one\n- two\n  1. sub\n\n> quoted\n> more\n\nsite <https://x.org> https://y.org'
		);
	});

	it('decodes entities and escapes', () => {
		expect(markdownToText('a &amp; b \\*c\\* &nbsp;')).toBe('a & b *c*');
	});
});

describe('markdownToHtml', () => {
	it('escapes raw HTML', () => {
		const html = markdownToHtml('<script>alert(1)</script> <b>x</b>');
		expect(html).not.toContain('<script>');
		expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
	});

	it('drops unsafe links', () => {
		const html = markdownToHtml('[a](javascript:alert(1)) [b](https://x.org)');
		expect(html).not.toContain('javascript:');
		expect(html).toContain('<a href="https://x.org">b</a>');
	});

	it('styles quotes inline', () => {
		expect(markdownToHtml('> hi')).toContain('<blockquote style="');
	});
});

describe('textToMarkdown', () => {
	it('shows plain text exactly as written', () => {
		const text =
			'*not bold* _x_ a<b> &amp;\n# not a heading\n1. not a list\n- nor this\n    not code\nhttps://x.org/a_b_c';
		const html = render(textToMarkdown(text));
		expect(html).not.toMatch(/<(em|strong|h1|ol|ul|pre|b)>/);
		expect(html).toContain('*not bold* _x_ a&lt;b&gt; &amp;amp;');
		expect(html).toContain('<a href="https://x.org/a_b_c">');
	});

	it('keeps quote levels apart', () => {
		const html = render(textToMarkdown('> > old\n> new\nreply'));
		expect(html).toMatch(
			/<blockquote>\s*<blockquote>\s*<p>old<\/p>\s*<\/blockquote>\s*<p>new<\/p>/
		);
		expect(html).toMatch(/<\/blockquote>\s*<p>reply<\/p>/);
	});

	it('quotes for replies', () => {
		expect(quoteMarkdown('a\n\nb')).toBe('> a\n>\n> b');
	});
});
