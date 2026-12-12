import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Harness from './ContextMenuHarness.test.svelte';

async function setup() {
	const onselect = vi.fn();
	const onwindowkey = vi.fn();
	await render(Harness, { onselect, onwindowkey });
	const target = page.getByRole('button', { name: 'Target' });
	return { onselect, onwindowkey, target };
}

describe('ContextMenu', () => {
	it('opens on right-click, with falsy entries dropped', async () => {
		const { target } = await setup();
		await target.click({ button: 'right' });
		await expect.element(page.getByRole('menu')).toBeVisible();
		expect(page.getByRole('menuitem').all()).toHaveLength(2);
		await expect.element(page.getByText('Row')).toBeVisible();
		await expect.element(target).toHaveAttribute('data-menu-open');
	});

	it('runs an item and closes', async () => {
		const { target, onselect } = await setup();
		await target.click({ button: 'right' });
		await page.getByRole('menuitem', { name: 'Delete' }).click();
		expect(onselect).toHaveBeenCalledWith('delete');
		await expect.element(page.getByRole('menu')).not.toBeInTheDocument();
		await expect.element(target).not.toHaveAttribute('data-menu-open');
	});

	it('is keyboard driven and keeps keys from the page', async () => {
		const { target, onselect, onwindowkey } = await setup();
		await target.click({ button: 'right' });
		await expect.element(page.getByRole('menuitem', { name: 'Archive' })).toHaveFocus();
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(page.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(page.getByRole('menuitem', { name: 'Archive' })).toHaveFocus();
		await userEvent.keyboard('d');
		await expect.element(page.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();
		await userEvent.keyboard('{Escape}');
		await expect.element(page.getByRole('menu')).not.toBeInTheDocument();
		expect(onselect).not.toHaveBeenCalled();
		expect(onwindowkey).not.toHaveBeenCalled();
	});

	it('closes when a pointer goes down outside it, not when one is released', async () => {
		const { target } = await setup();
		await target.click({ button: 'right' });
		// as on Linux: the menu opens on press, and the release lands outside it
		document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
		await expect.element(page.getByRole('menu')).toBeVisible();
		document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		await expect.element(page.getByRole('menu')).not.toBeInTheDocument();
	});

	it('keeps the browser menu off the page but not in text fields', async () => {
		await setup();
		const fire = (el: Element) =>
			el.dispatchEvent(
				new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })
			);
		expect(fire(document.body)).toBe(false);
		const input = document.body.appendChild(document.createElement('input'));
		expect(fire(input)).toBe(true);
		input.remove();
	});

	it('closes on a click outside', async () => {
		const { target } = await setup();
		await target.click({ button: 'right' });
		await expect.element(page.getByRole('menu')).toBeVisible();
		await userEvent.click(document.body, { position: { x: 5, y: 300 } });
		await expect.element(page.getByRole('menu')).not.toBeInTheDocument();
	});
});
