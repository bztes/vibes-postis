import type { Component } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { on } from 'svelte/events';

export type MenuAction = {
	label: string;
	icon?: Component;
	/** the keyboard shortcut, shown as a hint */
	shortcut?: string;
	danger?: boolean;
} & ({ onselect: () => void; href?: never } | { href: string; onselect?: never });

/** Falsy entries are dropped, so a menu can be written with conditions inline. */
export type MenuEntry = MenuAction | { heading: string } | 'separator' | false | null | undefined;

export type OpenMenu = {
	x: number;
	y: number;
	items: Exclude<MenuEntry, false | null | undefined>[];
	/** the element the menu belongs to; gets `data-menu-open` while it is open */
	target: HTMLElement;
	/** where focus goes back to when the menu closes */
	focus: Element | null;
};

/** The one open context menu, shown by ContextMenu.svelte. */
export const menu = $state<{ current: OpenMenu | null }>({ current: null });

/**
 * Opens a context menu for `node` from a `contextmenu` event (right-click, the
 * menu key or Shift+F10). The items are built now. A touch long press another
 * handler already claimed does not open it. Use it as an `oncontextmenu`
 * handler where there are many targets, such as list rows: Svelte delegates it.
 */
export function openMenu(e: MouseEvent, node: HTMLElement, items: () => MenuEntry[]) {
	if (e.defaultPrevented) return;
	const entries = items().filter((i) => !!i);
	if (!entries.length) return;
	e.preventDefault();
	// from the keyboard there is no pointer: open below the focused element
	const keyboard = e.button !== 2 && e.clientX === 0 && e.clientY === 0;
	const rect = (keyboard && e.target instanceof Element ? e.target : node).getBoundingClientRect();
	menu.current = {
		x: keyboard ? rect.left + 8 : e.clientX,
		y: keyboard ? rect.bottom : e.clientY,
		items: entries,
		target: node,
		focus: document.activeElement
	};
}

/** Opens a context menu on the element; see `openMenu`. */
export function contextmenu(items: () => MenuEntry[]): Attachment<HTMLElement> {
	return (node) => on(node, 'contextmenu', (e) => openMenu(e, node, items));
}
