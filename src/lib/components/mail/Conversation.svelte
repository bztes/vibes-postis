<script lang="ts">
	import { untrack } from 'svelte';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import ArchiveIcon from '@lucide/svelte/icons/archive';
	import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
	import FolderInputIcon from '@lucide/svelte/icons/folder-input';
	import ForwardIcon from '@lucide/svelte/icons/forward';
	import InboxIcon from '@lucide/svelte/icons/inbox';
	import MailIcon from '@lucide/svelte/icons/mail';
	import ReplyIcon from '@lucide/svelte/icons/reply';
	import ReplyAllIcon from '@lucide/svelte/icons/reply-all';
	import ShieldAlertIcon from '@lucide/svelte/icons/shield-alert';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import { thread, type MoveTarget } from '#lib/remote/mail.remote.js';
	import { composeHref } from '#lib/paths.js';
	import { Button } from '#lib/components/ui/index.js';
	import MessageCard from './MessageCard.svelte';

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

	const messages = $derived(await thread(id));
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
		class="sticky top-0 z-10 flex items-center gap-1 border-b border-zinc-100 bg-white/95 px-4 py-2 backdrop-blur"
	>
		<Button href={backHref} variant="ghost" size="icon" class="lg:hidden" aria-label="Back to list">
			<ArrowLeftIcon />
		</Button>
		{#if use === '\\Junk' || use === '\\Trash'}
			<Button variant="ghost" size="sm" onclick={() => onmove('inbox')} title="Move to Inbox">
				<InboxIcon />
				<span class="max-sm:sr-only">{use === '\\Junk' ? 'Not junk' : 'Restore'}</span>
			</Button>
		{/if}
		{#if use !== '\\Archive' && use !== '\\All'}
			<Button variant="ghost" size="sm" onclick={() => onmove('archive')} title="Archive (e)">
				<ArchiveIcon /> <span class="max-sm:sr-only">Archive</span>
			</Button>
		{/if}
		<Button
			variant="ghost"
			size="sm"
			onclick={() => onmove('trash')}
			title={use === '\\Trash' ? 'Delete forever' : 'Delete (#)'}
		>
			<Trash2Icon />
			<span class="max-sm:sr-only">{use === '\\Trash' ? 'Delete forever' : 'Delete'}</span>
		</Button>
		{#if use !== '\\Junk' && use !== '\\Sent' && use !== '\\Drafts'}
			<Button variant="ghost" size="sm" onclick={() => onmove('junk')} title="Move to Junk">
				<ShieldAlertIcon /> <span class="max-sm:sr-only">Junk</span>
			</Button>
		{/if}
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
		<p class="p-12 text-center text-sm text-zinc-500">This conversation is no longer here.</p>
	{:else}
		<h1 class="px-4 pt-6 pb-3 text-xl font-semibold text-zinc-900 sm:px-8">{subject}</h1>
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
