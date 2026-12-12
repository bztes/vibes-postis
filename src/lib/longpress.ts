import type { Attachment } from 'svelte/attachments';

const DELAY_MS = 500;
/** how far the finger may wander before it counts as a scroll */
const SLOP = 10;

/**
 * Calls `onpress` when a touch is held still. The click that follows is
 * swallowed, and so are the browser's own long-press menu and touch drag.
 * Mouse and pen are left alone.
 */
export function longpress(onpress: () => void): Attachment<HTMLElement> {
	return (node) => {
		let touch = false;
		let pressed = false;
		let start: { x: number; y: number } | null = null;
		let timer: ReturnType<typeof setTimeout> | undefined;

		const cancel = () => {
			clearTimeout(timer);
			start = null;
		};
		const swallow = (e: Event) => {
			e.preventDefault();
			e.stopImmediatePropagation();
		};

		const listeners: Record<string, (e: Event) => void> = {
			pointerdown: (e) => {
				const p = e as PointerEvent;
				touch = p.pointerType === 'touch';
				pressed = false;
				cancel();
				if (!touch || !p.isPrimary) return;
				start = { x: p.clientX, y: p.clientY };
				timer = setTimeout(() => {
					start = null;
					pressed = true;
					navigator.vibrate?.(10);
					onpress();
				}, DELAY_MS);
			},
			pointermove: (e) => {
				const p = e as PointerEvent;
				if (start && Math.hypot(p.clientX - start.x, p.clientY - start.y) > SLOP) cancel();
			},
			pointerup: cancel,
			pointercancel: cancel,
			click: (e) => {
				if (pressed) {
					pressed = false;
					swallow(e);
				}
			},
			contextmenu: (e) => touch && e.preventDefault(),
			dragstart: (e) => touch && swallow(e)
		};
		// capture, so these run before the element's own handlers
		for (const [type, fn] of Object.entries(listeners)) node.addEventListener(type, fn, true);
		return () => {
			cancel();
			for (const [type, fn] of Object.entries(listeners)) node.removeEventListener(type, fn, true);
		};
	};
}
