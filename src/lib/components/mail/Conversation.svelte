<script lang="ts">
	import { untrack } from 'svelte';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
	import FolderInputIcon from '@lucide/svelte/icons/folder-input';
	import ForwardIcon from '@lucide/svelte/icons/forward';
	import MailIcon from '@lucide/svelte/icons/mail';
	import ReplyIcon from '@lucide/svelte/icons/reply';
	import ReplyAllIcon from '@lucide/svelte/icons/reply-all';
	import { thread, type MoveTarget } from '#lib/remote/mail.remote.js';
	import { composeHref } from '#lib/paths.js';
	import { Button } from '#lib/components/ui/index.js';
	import MessageCard from './MessageCard.svelte';
	import { moveActions } from './actions.js';
	import { messageChanges } from './message-changes.svelte.js';

	let {
		id,
		backHref,
		onmove,
		onpickfolder,
		onflag,
		onunread,
		onseen
	}: {
		/** the message that was opened; its conversation is shown */
		id: number;
		backHref: string;
		onmove: (to: MoveTarget) => void;
		/** opens the folder picker */
		onpickfolder: () => void;
		onflag: (id: number, flagged: boolean) => void;
		onunread: () => void;
		onseen: (ids: number[]) => void;
	} = $props();

	const messages = $derived((await thread(id)).map((m) => messageChanges.message(m)));
	const opened = $derived(messages.find((m) => m.id === id) ?? messages.at(-1));
	const use = $derived(opened?.specialUse ?? null);
	const subject = $derived(messages[0]?.subject || '(no subject)');
	const last = $derived(messages.findLast((m) => !m.draft) ?? messages.at(-1));

	// unread messages open expanded and get marked as read; they stay expanded
	const unread = new SvelteSet<number>();
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping, not shown
	const requested = new Set<number>();
	const toggled = new SvelteMap<number, boolean>();

	$effect(() => {
		const ids = messages.filter((m) => !m.seen && !requested.has(m.id)).map((m) => m.id);
		if (!ids.length) return;
		untrack(() => {
			for (const i of ids) {
				requested.add(i);
				unread.add(i);
			}
			onseen(ids);
		});
	});

	const isOpen = (mid: number) =>
		toggled.get(mid) ?? (unread.has(mid) || mid === last?.id || messages.length === 1);
</script>

<article class="min-h-full">
	<div
		class="sticky top-0 z-10 flex items-center gap-1 border-b border-line bg-surface/95 px-4 py-2 backdrop-blur"
	>
		<Button href={backHref} variant="ghost" size="icon" class="lg:hidden" aria-label="Back to list">
			<ArrowLeftIcon />
		</Button>
		{#each moveActions(use) as a (a.to)}
			<Button variant="ghost" size="sm" onclick={() => onmove(a.to)} title={a.title}>
				<a.icon /> <span class="max-sm:sr-only">{a.label}</span>
			</Button>
		{/each}
		<Button variant="ghost" size="sm" onclick={onpickfolder} title="Move to… (v)">
			<FolderInputIcon /> <span class="max-sm:sr-only">Move</span>
		</Button>
		<div class="ml-auto">
			<Button
				variant="ghost"
				size="icon"
				onclick={onunread}
				aria-label="Mark as unread (u)"
				title="Mark as unread (u)"
			>
				<MailIcon />
			</Button>
		</div>
	</div>

	{#if !messages.length}
		<p class="p-12 text-center text-sm text-muted">This conversation is no longer here.</p>
	{:else}
		<h1 class="px-4 pt-6 pb-3 text-xl font-semibold text-fg sm:px-8">{subject}</h1>
		<div class="grid gap-3 px-2 pb-6 sm:px-6">
			{#each messages as m (m.id)}
				<MessageCard
					message={m}
					open={isOpen(m.id)}
					ontoggle={() => toggled.set(m.id, !isOpen(m.id))}
					{onflag}
				/>
			{/each}
		</div>
		{#if last && !last.draft}
			<div class="flex flex-wrap gap-2 px-4 pb-10 sm:px-8">
				<Button variant="secondary" href={composeHref({ reply: last.id })} title="Reply (r)">
					<ReplyIcon /> Reply
				</Button>
				<Button
					variant="secondary"
					href={composeHref({ reply: last.id, all: true })}
					title="Reply all (a)"
				>
					<ReplyAllIcon /> Reply all
				</Button>
				<Button variant="secondary" href={composeHref({ forward: last.id })} title="Forward (f)">
					<ForwardIcon /> Forward
				</Button>
			</div>
		{/if}
	{/if}
</article>
