import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { Marked } from 'marked';
import { MARKDOWN_OPTIONS } from '#lib/markdown.js';
import MarkdownEditor from './MarkdownEditor.svelte';

const toHtml = (md: string) => new Marked(MARKDOWN_OPTIONS).parse(md, { async: false });

async function setup(value: string, props: { roomAbove?: boolean } = {}) {
	const onchange = vi.fn<(md: string) => void>();
	await render(MarkdownEditor, { value, onchange, autofocus: true, ...props });
	const box = page.getByRole('textbox', { name: 'Message' });
	await expect.element(box).toBeVisible();
	return { onchange, box, last: () => onchange.mock.lastCall?.[0] };
}

describe('MarkdownEditor', () => {
	it('shows Markdown formatted', async () => {
		await setup('**bold** and _it_\nnext line\n\n> quote\n\n- a\n- b');
		await expect
			.element(page.getByText('bold', { exact: true }))
			.toHaveProperty('tagName', 'STRONG');
		await expect.element(page.getByText('quote')).toBeVisible();
		expect(document.querySelectorAll('.md-content li')).toHaveLength(2);
		expect(document.querySelectorAll('.md-content br').length).toBeGreaterThan(0);
	});

	it('does not count loading as an edit', async () => {
		const { onchange } = await setup('> quoted', { roomAbove: true });
		expect(onchange).not.toHaveBeenCalled();
	});

	it('sends literal characters as text, not formatting', async () => {
		// typing `*a*` formats as you type; characters that stay text must stay text
		const { box, last } = await setup('2 \\* 3 \\* 4 and \\_x\\_ and \\[y\\] &lt;b&gt;');
		await expect.element(box).toHaveTextContent('2 * 3 * 4 and _x_ and [y] <b>');
		await box.click();
		await userEvent.keyboard('{End}!');
		const html = toHtml(last()!);
		expect(html).not.toMatch(/<(em|strong|b)>/);
		expect(html).toContain('2 * 3 * 4 and _x_ and [y] &lt;b&gt;!');
	});

	it('keeps line starts as text after an edit', async () => {
		const { box, last } = await setup('\\-- \nAnn\n1\\. not a list\n\\# no heading\n\\+ plus');
		await box.click();
		await userEvent.keyboard('{Control>}{End}{/Control}!');
		const html = toHtml(last()!);
		expect(html).not.toMatch(/<(h\d|ol|ul|li|hr)>/);
		expect(html).toContain('1. not a list');
	});

	it('keeps formatting from the toolbar', async () => {
		const { last } = await setup('');
		await page.getByRole('button', { name: 'Bold (Ctrl+B)' }).click();
		await userEvent.keyboard('loud');
		expect(last()).toBe('**loud**');
	});

	it('keeps a line break as a line break', async () => {
		const { box, last } = await setup('');
		await box.click();
		await userEvent.keyboard('one{Shift>}{Enter}{/Shift}two{Enter}three');
		const md = last()!;
		const html = toHtml(md);
		expect(html).toMatch(/one<br>\s*two/);
		expect(html).toMatch(/<p>three<\/p>/);
	});
});
