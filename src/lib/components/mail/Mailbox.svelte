<script lang="ts">
	import { untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import FolderInputIcon from '@lucide/svelte/icons/folder-input';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import MailIcon from '@lucide/svelte/icons/mail';
	import MailOpenIcon from '@lucide/svelte/icons/mail-open';
	import StarIcon from '@lucide/svelte/icons/star';
	import XIcon from '@lucide/svelte/icons/x';
	import {
		loadOlder,
		messages,
		moveTo,
		search as searchMail,
		setFlags,
		type MessageItem,
		type MoveTarget
	} from '#lib/remote/mail.remote.js';
	import { composeHref, mailHref } from '#lib/paths.js';
	import { Alert, Button } from '#lib/components/ui/index.js';
	import MenuButton from '#lib/components/MenuButton.svelte';
	import Conversation from './Conversation.svelte';
	import MessageList from './MessageList.svelte';
	import MoveDialog from './MoveDialog.svelte';
	import SearchBox from './SearchBox.svelte';
	import { isArchive, moveActions } from './actions.js';

	let {
		folderId,
		messageId,
		search
	}: {
		folderId: number;
		messageId: number | null;
		/** from the URL: ?q=…&all */
		search: { q: string; all: boolean } | null;
	} = $props();

	const PAGE = 100;
	let limit = $state(PAGE);
	const data = $derived(await messages({ folderId, limit }));
	const results = $derived(search ? await searchMail({ folderId, ...search }) : null);
	const list = $derived(results ? results.messages : data.messages);
	const use = $derived(data.folder.specialUse);
	const isDrafts = $derived(use === '\\Drafts');
	// a conversation is selected through any of its messages
	const index = $derived(
		messageId === null ? -1 : list.findIndex((m) => m.id === messageId || m.ids.includes(messageId))
	);
	const current = $derived(index >= 0 ? list[index] : null);
	const showRecipients = $derived(
		!results && (data.folder.specialUse === '\\Sent' || data.folder.specialUse === '\\Drafts')
	);
	const query = $derived(
		search ? `?${new URLSearchParams({ q: search.q, ...(search.all ? { all: '' } : {}) })}` : ''
	);

	let error = $state('');
	let backfillRequestedAt = $state(-1);
	let searchBox = $state<{ focus: () => void }>();
	/** what the open folder picker moves */
	let picking = $state<MessageItem[] | null>(null);

	/** checked conversations, by id; only those still in the list count */
	const checkedIds = new SvelteSet<number>();
	const checked = $derived(checkedIds.size ? list.filter((m) => checkedIds.has(m.id)) : []);
	const allFlagged = $derived(checked.every((m) => m.flagged));
	const anyUnseen = $derived(checked.some((m) => !m.seen));
	/** where a shift-click range starts */
	let anchor: number | null = null;

	// a selection belongs to one folder or search
	$effect.pre(() => {
		void folderId;
		void query;
		untrack(() => checkedIds.clear());
	});

	function check(m: MessageItem, range: boolean) {
		const on = !checkedIds.has(m.id);
		// a range starts at the last row toggled, or at the open conversation
		const start = checked.length ? anchor : (current?.id ?? null);
		const from = range && start !== null ? list.findIndex((x) => x.id === start) : -1;
		const to = list.findIndex((x) => x.id === m.id);
		const items =
			from >= 0 && to >= 0 ? list.slice(Math.min(from, to), Math.max(from, to) + 1) : [m];
		for (const x of items) {
			if (on) checkedIds.add(x.id);
			else checkedIds.delete(x.id);
		}
		anchor = m.id;
	}

	function checkAll() {
		if (checked.length === list.length) checkedIds.clear();
		else for (const m of list) checkedIds.add(m.id);
	}

	const opened = $derived(current ? [current] : []);
	/** What list actions apply to: the checked conversations, else the open one. */
	const targets = $derived(checked.length ? checked : opened);

	const hrefFor = (m: MessageItem) =>
		isDrafts && !results ? composeHref({ draft: m.id }) : mailHref(folderId, m.id) + query;

	function open(id?: number, replace = false) {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved path + query string
		void goto(mailHref(folderId, id) + query, { replace });
	}

	async function run(action: () => Promise<unknown>) {
		error = '';
		try {
			await action();
		} catch (e) {
			error =
				(e as { body?: { message?: string } }).body?.message ??
				(e instanceof Error ? e.message : 'Something went wrong');
		}
	}

	function more() {
		if (results || !data.hasMore) return;
		if (list.length >= limit) {
			limit += PAGE;
		} else if (backfillRequestedAt !== list.length) {
			// the cache is exhausted: ask the server for older messages
			backfillRequestedAt = list.length;
			limit = list.length + 500;
			void run(() => loadOlder(folderId));
		}
	}

	/**
	 * Archive/delete/move conversations (the open one by default). If the open
	 * one goes, open the next that stays right away, then tell the server.
	 */
	function move(to: MoveTarget, items = opened) {
		if (to === 'archive' && isArchive(use)) return;
		const ids = items.length ? items.flatMap((m) => m.ids) : messageId !== null ? [messageId] : [];
		if (!ids.length) return;
		if (messageId !== null && ids.includes(messageId)) {
			let next: MessageItem | undefined;
			if (index >= 0) {
				const gone = new Set(ids);
				const stays = (m: MessageItem) => !m.ids.some((id) => gone.has(id));
				next = list.slice(index + 1).find(stays) ?? list.slice(0, index).findLast(stays);
			}
			open(next?.id, true);
		}
		for (const m of items) checkedIds.delete(m.id);
		void run(() => moveTo({ ids, to }));
	}

	/** Opens the folder picker for these conversations (the open one if none is listed). */
	function pickFolder(items: MessageItem[]) {
		if (items.length || messageId !== null) picking = items;
	}

	/** Starring a conversation stars its newest message; unstarring clears them all. */
	function flagItems(items: MessageItem[], flagged: boolean) {
		const ids = items.flatMap((m) => (flagged ? [m.id] : m.ids));
		void run(() => setFlags({ ids, flagged }));
	}

	/** Stars them all, or if they all are, unstars them. */
	function toggleStar(items: MessageItem[]) {
		if (items.length) flagItems(items, !items.every((m) => m.flagged));
	}

	/** Marking read covers every message; marking unread only the newest of each. */
	function markItems(items: MessageItem[], seen: boolean) {
		const ids = items.flatMap((m) => (seen ? m.ids : [m.id]));
		void run(() => setFlags({ ids, seen }));
	}

	const flagMessage = (id: number, flagged: boolean) => run(() => setFlags({ ids: [id], flagged }));

	function markUnread() {
		if (messageId === null) return;
		const ids = current ? [current.id] : [messageId];
		open(undefined);
		void run(() => setFlags({ ids, seen: false }));
	}

	const markSeen = (ids: number[]) => run(() => setFlags({ ids, seen: true }));

	function onkeydown(e: KeyboardEvent) {
		const target = e.target as HTMLElement;
		if (
			e.metaKey ||
			e.ctrlKey ||
			e.altKey ||
			target.closest('input, textarea, select, [contenteditable], dialog')
		)
			return;
		const step = (d: number) => {
			const m = list[index < 0 ? 0 : index + d];
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved path + query string
			if (m) void goto(hrefFor(m), { replace: true });
		};
		const reply = (params: { all?: boolean; forward?: boolean }) => {
			if (!current) return;
			void goto(
				params.forward
					? composeHref({ forward: current.id })
					: composeHref({ reply: current.id, all: params.all })
			);
		};
		const handlers: Record<string, () => void> = {
			j: () => step(1),
			k: () => step(-1),
			x: () => void (current && check(current, false)),
			e: () => move('archive', targets),
			'#': () => move('trash', targets),
			Delete: () => move('trash', targets),
			v: () => pickFolder(targets),
			s: () => toggleStar(targets),
			u: () => (checked.length ? markItems(checked, false) : markUnread()),
			c: () => void goto(composeHref({ account: data.folder.accountId })),
			r: () => reply({}),
			a: () => reply({ all: true }),
			f: () => reply({ forward: true }),
			'/': () => searchBox?.focus(),
			Escape: () => (checked.length ? checkedIds.clear() : messageId !== null && open(undefined))
		};
		const handler = handlers[e.key];
		if (handler) {
			e.preventDefault();
			handler();
		}
	}
</script>

<svelte:head>
	<title>
		{search
			? `${search.q} · Search`
			: `${data.folder.unseen ? `(${data.folder.unseen}) ` : ''}${data.folder.name}`} · Postis
	</title>
</svelte:head>

<svelte:window {onkeydown} />

{#if picking}
	{@const items = picking}
	<MoveDialog
		bind:open={() => true, (v) => void (v || (picking = null))}
		folderId={items[0]?.folderId ?? folderId}
		onpick={(to: number) => move(to, items)}
	/>
{/if}

<div class="flex h-full">
	<section
		class={[
			'flex w-full shrink-0 flex-col border-r border-zinc-200 lg:w-96',
			messageId !== null && 'max-lg:hidden'
		]}
		aria-label="Messages"
	>
		<header class="grid shrink-0 gap-2 border-b border-zinc-100 px-5 pt-3 pb-2.5">
			<div class="flex h-8 items-center gap-2">
				<MenuButton />
				<h1 class="truncate font-semibold">{data.folder.name}</h1>
				<span class="truncate text-xs text-zinc-500 max-sm:hidden">{data.folder.accountEmail}</span>
				<span class="ml-auto shrink-0 text-xs text-zinc-500 tabular-nums">
					{#if results}
						{results.messages.length} found
					{:else}
						{[data.folder.unseen && `${data.folder.unseen} unread`, `${data.folder.total} total`]
							.filter(Boolean)
							.join(' · ')}
					{/if}
				</span>
			</div>
			<SearchBox bind:this={searchBox} {folderId} folderName={data.folder.name} {search} />
		</header>
		{#if checked.length}
			<div
				class="flex shrink-0 items-center gap-0.5 border-b border-zinc-100 bg-zinc-50 py-1 pr-2 pl-2.5"
				role="toolbar"
				aria-label="Selected conversations"
			>
				<input
					type="checkbox"
					class="size-4 cursor-pointer rounded border-zinc-300 accent-indigo-600"
					aria-label="Select all"
					checked={checked.length === list.length}
					indeterminate={checked.length < list.length}
					onchange={checkAll}
				/>
				<span class="mr-auto pl-2 text-sm text-zinc-700 tabular-nums">
					{checked.length} selected
				</span>
				{#each moveActions(use) as a (a.to)}
					<Button
						variant="ghost"
						size="icon"
						onclick={() => move(a.to, checked)}
						aria-label={a.label}
						title={a.title}
					>
						<a.icon />
					</Button>
				{/each}
				<Button
					variant="ghost"
					size="icon"
					onclick={() => pickFolder(checked)}
					aria-label="Move to…"
					title="Move to… (v)"
				>
					<FolderInputIcon />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					onclick={() => toggleStar(checked)}
					aria-label={allFlagged ? 'Remove star' : 'Star'}
					title="{allFlagged ? 'Remove star' : 'Star'} (s)"
				>
					<StarIcon class={allFlagged ? 'fill-current text-amber-500' : ''} />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					onclick={() => markItems(checked, anyUnseen)}
					aria-label={anyUnseen ? 'Mark as read' : 'Mark as unread'}
					title={anyUnseen ? 'Mark as read' : 'Mark as unread (u)'}
				>
					{#if anyUnseen}<MailOpenIcon />{:else}<MailIcon />{/if}
				</Button>
				<Button
					variant="ghost"
					size="icon"
					onclick={() => checkedIds.clear()}
					aria-label="Clear selection"
					title="Clear selection (Esc)"
				>
					<XIcon />
				</Button>
			</div>
		{/if}
		{#if error}
			<div class="border-b border-zinc-100 p-3"><Alert tone="error">{error}</Alert></div>
		{/if}
		{#if results?.failed.length}
			<div class="border-b border-zinc-100 p-3">
				<Alert tone="error">
					Some folders could not be searched: {results.failed.join('; ')}
				</Alert>
			</div>
		{/if}
		<div class="flex-1 overflow-y-auto">
			{#if list.length}
				<MessageList
					messages={list}
					{hrefFor}
					selectedId={current?.id ?? messageId}
					{showRecipients}
					hasMore={!results && data.hasMore}
					onmore={more}
					onflag={(m: MessageItem, flagged: boolean) => flagItems([m], flagged)}
					onmove={(to: MoveTarget, m: MessageItem) =>
						move(to, checkedIds.has(m.id) ? checked : [m])}
					checked={checkedIds}
					selecting={checked.length > 0}
					oncheck={check}
				/>
			{:else if results}
				<p class="p-8 text-center text-sm text-zinc-500">Nothing found</p>
			{:else if !data.folder.synced}
				<p class="flex items-center justify-center gap-2 p-8 text-sm text-zinc-500">
					<LoaderCircleIcon class="size-4 animate-spin" /> Syncing…
				</p>
			{:else}
				<p class="p-8 text-center text-sm text-zinc-500">No messages</p>
			{/if}
		</div>
	</section>

	<section
		class={['min-w-0 flex-1 overflow-y-auto', messageId === null && 'max-lg:hidden']}
		aria-label="Conversation"
	>
		{#if messageId !== null}
			{#key messageId}
				<svelte:boundary>
					<Conversation
						id={messageId}
						backHref={mailHref(folderId) + query}
						onmove={move}
						onpickfolder={() => pickFolder(opened)}
						onflag={flagMessage}
						onunread={markUnread}
						onseen={markSeen}
					/>
					{#snippet pending()}
						<div class="flex items-center justify-center gap-2 p-12 text-sm text-zinc-500">
							<LoaderCircleIcon class="size-4 animate-spin" /> Loading message…
						</div>
					{/snippet}
					{#snippet failed(e, retry)}
						<div class="grid justify-items-center gap-3 p-12 text-center text-sm text-zinc-600">
							<p>
								{(e as { body?: { message?: string } }).body?.message ??
									'Could not load this message.'}
							</p>
							<button class="font-medium text-zinc-900 underline" onclick={retry}>Try again</button>
						</div>
					{/snippet}
				</svelte:boundary>
			{/key}
		{:else}
			<div class="grid h-full place-items-center text-center text-sm text-zinc-400">
				<div>
					<MailOpenIcon class="mx-auto mb-3 size-8" />
					<p>Select a message</p>
					<p class="mt-1 max-w-72 text-xs">
						j / k next/previous · x or Ctrl/Shift-click select · e archive · # delete · v move to ·
						s star · u unread · c write · r reply · a reply all · f forward · / search
					</p>
				</div>
			</div>
		{/if}
	</section>
</div>
