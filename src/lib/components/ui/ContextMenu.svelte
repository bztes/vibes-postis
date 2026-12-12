<!-- Shows the context menu opened by `openMenu` or the `contextmenu` attachment. Mount once, in the app layout. -->
<script lang="ts">
	import { on } from 'svelte/events';
	import { menu, type OpenMenu } from './context-menu.svelte.js';

	/** viewport margin the menu keeps */
	const EDGE = 8;

	/** Positions and shows the menu, and closes it when the page scrolls or resizes. */
	function show(m: OpenMenu) {
		return (node: HTMLElement) => {
			m.target.dataset.menuOpen = '';
			node.showPopover();
			const { width, height } = node.getBoundingClientRect();
			// flip to the other side of the pointer where it would not fit
			const x = m.x + width > innerWidth - EDGE ? m.x - width : m.x;
			const y = m.y + height > innerHeight - EDGE ? m.y - height : m.y;
			node.style.left = `${Math.max(EDGE, Math.min(x, innerWidth - width - EDGE))}px`;
			node.style.top = `${Math.max(EDGE, Math.min(y, innerHeight - height - EDGE))}px`;
			items(node)[0]?.focus();

			const dismiss = (e: Event) => {
				if (!(e.target instanceof Node && node.contains(e.target))) close(m, false);
			};
			const off = [
				// on pointer down only: on Linux the menu opens on press, and its release must not close it
				on(window, 'pointerdown', dismiss, { capture: true }),
				on(window, 'scroll', dismiss, { capture: true }),
				on(window, 'resize', dismiss),
				// a click into a mail's iframe does not reach the page
				on(window, 'blur', dismiss)
			];
			return () => {
				for (const f of off) f();
				delete m.target.dataset.menuOpen;
			};
		};
	}

	/** Closes the menu, unless another one opened since. */
	function close(m: OpenMenu, restoreFocus: boolean) {
		if (menu.current !== m) return;
		// before an action runs, so a dialog it opens keeps its focus
		if (restoreFocus && m.focus instanceof HTMLElement && m.focus.isConnected) m.focus.focus();
		menu.current = null;
	}

	const items = (node: HTMLElement) => [...node.querySelectorAll<HTMLElement>('[role="menuitem"]')];

	function onkeydown(e: KeyboardEvent, m: OpenMenu) {
		// the page's own shortcuts must not see keys meant for the menu
		e.stopPropagation();
		const node = e.currentTarget as HTMLElement;
		const all = items(node);
		const at = all.indexOf(document.activeElement as HTMLElement);
		const go = (i: number) => all[(i + all.length) % all.length]?.focus();
		const keys: Record<string, () => void> = {
			ArrowDown: () => go(at + 1),
			ArrowUp: () => go(at < 0 ? -1 : at - 1),
			Home: () => go(0),
			End: () => go(-1),
			Escape: () => close(m, true),
			Tab: () => close(m, true)
		};
		const key = keys[e.key];
		if (key) {
			e.preventDefault();
			key();
		} else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
			// type-ahead: the next item starting with that letter
			const k = e.key.toLowerCase();
			const next = [...all.slice(at + 1), ...all.slice(0, at + 1)].find((el) =>
				el.textContent?.trim().toLowerCase().startsWith(k)
			);
			next?.focus();
		}
	}

	const itemClass = (danger?: boolean) => [
		'flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm outline-none select-none',
		'[&_svg]:size-4 [&_svg]:shrink-0',
		danger ? 'text-danger focus:bg-danger/10' : 'text-fg focus:bg-raised [&_svg]:text-muted'
	];
</script>

<svelte:document
	oncontextmenu={(e: MouseEvent) => {
		// no browser menu in the app, except in text fields: paste and spelling suggestions live there
		const t = e.target;
		if (!(
			t instanceof Element &&
			t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
		))
			e.preventDefault();
	}}
/>

{#key menu.current}
	{#if menu.current}
		{@const m = menu.current}
		<div
			popover="manual"
			role="menu"
			tabindex="-1"
			class={[
				'inset-auto m-0 max-h-[calc(100dvh-1rem)] min-w-48 overflow-y-auto rounded-lg border border-line bg-surface p-1 text-fg shadow-lg',
				'transition-opacity duration-100 starting:open:opacity-0'
			]}
			{@attach show(m)}
			onkeydown={(e) => onkeydown(e, m)}
		>
			{#each m.items as item, i (i)}
				{#if item === 'separator'}
					<div role="separator" class="-mx-1 my-1 h-px bg-line"></div>
				{:else if 'heading' in item}
					<div class="px-2 pt-1 pb-1.5 text-xs font-medium text-muted">{item.heading}</div>
				{:else}
					<!-- eslint-disable svelte/no-navigation-without-resolve -- callers pass resolved paths -->
					<svelte:element
						this={item.href ? 'a' : 'button'}
						href={item.href}
						type={item.href ? undefined : 'button'}
						role="menuitem"
						tabindex="-1"
						class={itemClass(item.danger)}
						onpointermove={(e: PointerEvent) => (e.currentTarget as HTMLElement).focus()}
						onclick={() => {
							// a link keeps focus where it goes; an action gets it back first
							close(m, !item.href);
							item.onselect?.();
						}}
					>
						{#if item.icon}<item.icon />{/if}
						<span class="flex-1 truncate">{item.label}</span>
						{#if item.shortcut}
							<kbd class="pl-4 font-sans text-xs text-muted">{item.shortcut}</kbd>
						{/if}
					</svelte:element>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				{/if}
			{/each}
		</div>
	{/if}
{/key}
