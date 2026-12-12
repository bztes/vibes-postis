<script lang="ts">
	import PaperclipIcon from '@lucide/svelte/icons/paperclip';
	import StarIcon from '@lucide/svelte/icons/star';
	import ReplyIcon from '@lucide/svelte/icons/reply';
	import type { MessageItem, MoveTarget } from '#lib/remote/mail.remote.js';
	import { displayName, displayNames, listDate } from '#lib/format.js';
	import { longpress } from '#lib/longpress.js';
	import { openMenu, type MenuEntry } from '#lib/components/ui/index.js';
	import { drag } from './drag.js';

	let {
		messages,
		hrefFor,
		selectedId,
		showRecipients,
		hasMore,
		onmore,
		onflag,
		onmove,
		checked,
		selecting,
		oncheck,
		menu
	}: {
		messages: MessageItem[];
		hrefFor: (m: MessageItem) => string;
		selectedId: number | null;
		/** Sent/Drafts: show who it went to instead of the sender */
		showRecipients: boolean;
		hasMore: boolean;
		onmore: () => void;
		onflag: (m: MessageItem, flagged: boolean) => void;
		/** dropped onto a sidebar folder */
		onmove: (to: MoveTarget, m: MessageItem) => void;
		/** ids of the checked conversations */
		checked: ReadonlySet<number>;
		/** any conversation is checked */
		selecting: boolean;
		/** toggles a conversation; with `range`, everything since the last one toggled */
		oncheck: (m: MessageItem, range: boolean) => void;
		/** the row's context menu */
		menu: (m: MessageItem) => MenuEntry[];
	} = $props();

	const now = new Date();

	/**
	 * Calls onmore while the end of the list is in view. Recreated whenever the
	 * list grows (`count`), because an observer only reports changes and the end
	 * may still be visible after more messages arrived.
	 */
	const sentinel = (count: number) => (node: HTMLElement) => {
		void count;
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) onmore();
			},
			{ rootMargin: '400px' }
		);
		observer.observe(node);
		return () => observer.disconnect();
	};

	function scrollIntoView(node: HTMLElement, selected: boolean) {
		if (selected) node.scrollIntoView({ block: 'nearest' });
	}

	/** the last row press came from a finger: while selecting, a tap toggles instead of opening */
	let touch = false;

	function onclick(e: MouseEvent, m: MessageItem) {
		if (e.metaKey || e.ctrlKey || e.shiftKey || (touch && selecting)) {
			e.preventDefault();
			oncheck(m, e.shiftKey);
		}
	}
</script>

<ul class="divide-y divide-line">
	{#each messages as m (m.id)}
		{@const selected = m.id === selectedId}
		{@const isChecked = checked.has(m.id)}
		<li
			class="group relative"
			{@attach (node: HTMLElement) => scrollIntoView(node, selected)}
			oncontextmenu={(e) => openMenu(e, e.currentTarget, () => menu(m))}
		>
			<!-- eslint-disable svelte/no-navigation-without-resolve -- hrefFor builds on resolve() -->
			<a
				href={hrefFor(m)}
				class={[
					// no iOS link preview or text selection on a long press
					'block py-2.5 pr-10 pl-5 select-none [-webkit-touch-callout:none]',
					// checked: its own background; open: a bar on the left edge, so both can show
					isChecked ? 'bg-primary/15' : selected ? 'bg-primary/10' : 'hover:bg-raised',
					selected && 'shadow-[inset_3px_0_0] shadow-primary',
					// the row whose context menu is open
					'group-data-menu-open:outline-2 group-data-menu-open:-outline-offset-2 group-data-menu-open:outline-ring/50',
					!m.seen &&
						'before:absolute before:top-4 before:left-2 before:size-1.5 before:rounded-full before:bg-primary/100'
				]}
				aria-current={selected ? 'true' : undefined}
				onmousedown={(e) => {
					// shift-click would select text
					if (e.shiftKey) e.preventDefault();
				}}
				onclick={(e) => onclick(e, m)}
				onpointerdown={(e) => (touch = e.pointerType === 'touch')}
				{@attach longpress(() => oncheck(m, false))}
				ondragstart={(e) => {
					if (e.dataTransfer) {
						e.dataTransfer.setData('text/plain', m.subject || '(no subject)');
						e.dataTransfer.effectAllowed = 'move';
					}
					drag.current = { folderId: m.folderId, move: (to) => onmove(to, m) };
				}}
				ondragend={() => (drag.current = null)}
			>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
				<div class="flex items-baseline gap-2">
					<span
						class={[
							'min-w-0 flex-1 truncate text-sm',
							m.seen ? 'text-fg' : 'font-semibold text-fg'
						]}
					>
						{showRecipients
							? `To: ${displayNames(m.to)}`
							: displayName(m.from[0]) || '(unknown sender)'}
					</span>
					{#if m.ids.length > 1}
						<span
							class="shrink-0 text-xs text-muted tabular-nums"
							aria-label="{m.ids.length} messages"
						>
							{m.ids.length}
						</span>
					{/if}
					<time class="shrink-0 text-xs text-muted tabular-nums" datetime={m.date.toISOString()}>
						{listDate(m.date, now)}
					</time>
				</div>
				<div class="mt-0.5 flex items-center gap-1.5">
					{#if m.answered}<ReplyIcon
							class="size-3.5 shrink-0 text-muted"
							aria-label="Replied"
						/>{/if}
					<span class={['min-w-0 flex-1 truncate text-sm', m.seen ? 'text-muted' : 'text-fg']}>
						{m.subject || '(no subject)'}
					</span>
					{#if m.hasAttachments}
						<PaperclipIcon class="size-3.5 shrink-0 text-muted" aria-label="Has attachments" />
					{/if}
				</div>
			</a>
			<button
				class={[
					'absolute top-2 right-2 grid size-7 place-items-center rounded-md hover:bg-raised',
					m.flagged
						? 'text-warning'
						: 'text-muted/50 opacity-0 group-hover:opacity-100 focus:opacity-100'
				]}
				aria-label={m.flagged ? 'Remove star' : 'Star'}
				aria-pressed={m.flagged}
				onclick={() => onflag(m, !m.flagged)}
			>
				<StarIcon class={['size-4', m.flagged && 'fill-current']} />
			</button>
		</li>
	{/each}
</ul>
{#if hasMore}
	<div class="py-4 text-center text-xs text-muted" {@attach sentinel(messages.length)}>
		Loading older messages…
	</div>
{/if}
