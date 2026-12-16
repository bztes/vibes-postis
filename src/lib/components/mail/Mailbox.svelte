<script lang="ts">
	import { flushSync, tick, untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
	import CircleXIcon from '@lucide/svelte/icons/circle-x';
	import FolderInputIcon from '@lucide/svelte/icons/folder-input';
	import ForwardIcon from '@lucide/svelte/icons/forward';
	import MailIcon from '@lucide/svelte/icons/mail';
	import MailOpenIcon from '@lucide/svelte/icons/mail-open';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import ReplyIcon from '@lucide/svelte/icons/reply';
	import ReplyAllIcon from '@lucide/svelte/icons/reply-all';
	import StarIcon from '@lucide/svelte/icons/star';
	import XIcon from '@lucide/svelte/icons/x';
	import {
		loadOlder,
		messages,
		moveTo,
		search as searchMail,
		setFlags,
		sidebar,
		type MessageItem,
		type MoveTarget
	} from '#lib/remote/mail.remote.js';
	import { composeHref, viewHref } from '#lib/paths.js';
	import type { View } from '#lib/schemas.js';
	import { Alert, Button, EmptyState, Spinner, type MenuEntry } from '#lib/components/ui/index.js';
	import MenuButton from '#lib/components/MenuButton.svelte';
	import Conversation from './Conversation.svelte';
	import MessageList from './MessageList.svelte';
	import MoveDialog from './MoveDialog.svelte';
	import SearchBox from './SearchBox.svelte';
	import { isArchive, moveActions } from './actions.js';
	import { messageChanges } from './message-changes.svelte.js';

	let {
		view,
		messageId,
		search
	}: {
		view: View;
		messageId: number | null;
		/** from the URL: ?q=… */
		search: { q: string } | null;
	} = $props();

	const PAGE = 100;
	let limit = $state(PAGE);
	const data = $derived('folder' in view ? await messages({ folderId: view.folder, limit }) : null);
	const results = $derived(search ? await searchMail({ view, q: search.q }) : null);
	const accountId = $derived('account' in view ? view.account : data?.folder.accountId);
	const accountEmail = $derived(
		data?.folder.accountEmail ?? (await sidebar()).find((a) => a.id === accountId)?.email
	);
	const list = $derived(messageChanges.conversations(results?.messages ?? data?.messages ?? []));
	const use = $derived(data?.folder.specialUse ?? null);
	const label = $derived(data?.folder.name ?? 'Search');
	const isDrafts = $derived(use === '\\Drafts');
	// a conversation is selected through any of its messages
	const index = $derived(
		messageId === null ? -1 : list.findIndex((m) => m.id === messageId || m.ids.includes(messageId))
	);
	const current = $derived(index >= 0 ? list[index] : null);
	const showRecipients = $derived(!results && (use === '\\Sent' || use === '\\Drafts'));
	const query = $derived(search ? `?${new URLSearchParams({ q: search.q })}` : '');

	let error = $state('');
	let backfillRequestedAt = $state(-1);
	let searchBox = $state<{ focus: () => void }>();
	/** what the open folder picker moves, and the folder whose siblings it lists */
	let picking = $state<{ items: MessageItem[]; from: number } | null>(null);

	/** checked conversations, by id; only those still in the list count */
	const checkedIds = new SvelteSet<number>();
	const checked = $derived(checkedIds.size ? list.filter((m) => checkedIds.has(m.id)) : []);
	const allFlagged = $derived(checked.every((m) => m.flagged));
	const anyUnseen = $derived(checked.some((m) => !m.seen));
	/** where a shift-click range starts */
	let anchor: number | null = null;

	// new data from the server shows what it has done
	$effect(() => {
		void data;
		void results;
		untrack(() => messageChanges.confirm());
	});

	// a selection belongs to one folder or search
	$effect.pre(() => {
		void view;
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

	/** a row opens in the composer, as a draft */
	const rowsAreDrafts = $derived(isDrafts && !results);
	const hrefFor = (m: MessageItem) =>
		rowsAreDrafts ? composeHref({ draft: m.id }) : viewHref(view, m.id) + query;

	function open(id?: number, replace = false) {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved path + query string
		void goto(viewHref(view, id) + query, { replace });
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
		if (results || !data?.hasMore) return;
		if (list.length >= limit) {
			limit += PAGE;
		} else if (backfillRequestedAt !== list.length) {
			// the cache is exhausted: ask the server for older messages
			backfillRequestedAt = list.length;
			limit = list.length + 500;
			const { id } = data.folder;
			void run(() => loadOlder(id));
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
		const leaving = messageId !== null && ids.includes(messageId);
		let next: MessageItem | undefined;
		if (leaving && index >= 0) {
			const gone = new Set(ids);
			const stays = (m: MessageItem) => !m.ids.some((id) => gone.has(id));
			next = list.slice(index + 1).find(stays) ?? list.slice(0, index).findLast(stays);
		}
		for (const m of items) checkedIds.delete(m.id);
		void run(() => messageChanges.send(ids, { gone: true }, () => moveTo({ ids, to })));
		// show the rows gone now: opening the next one waits for its thread to load
		flushSync();
		if (leaving) open(next?.id, true);
	}

	/** Opens the folder picker for these conversations (the open one if none is listed). */
	function pickFolder(items: MessageItem[]) {
		const from = items[0]?.folderId ?? current?.folderId ?? data?.folder.id;
		if (from !== undefined && (items.length || messageId !== null)) picking = { items, from };
	}

	/** Starring a conversation stars its newest message; unstarring clears them all. */
	function flagItems(items: MessageItem[], flagged: boolean) {
		const ids = items.flatMap((m) => (flagged ? [m.id] : m.ids));
		void flag(ids, { flagged });
	}

	/** Stars them all, or if they all are, unstars them. */
	function toggleStar(items: MessageItem[]) {
		if (items.length) flagItems(items, !items.every((m) => m.flagged));
	}

	/** Marking read covers every message; marking unread only the newest of each. */
	function markItems(items: MessageItem[], seen: boolean) {
		const ids = items.flatMap((m) => (seen ? m.ids : [m.id]));
		void flag(ids, { seen });
	}

	/** Sets flags, showing them before the server is done. */
	const flag = (ids: number[], change: { seen?: boolean; flagged?: boolean }) =>
		run(() => messageChanges.send(ids, change, () => setFlags({ ids, ...change })));

	const flagMessage = (id: number, flagged: boolean) => flag([id], { flagged });

	function markUnread() {
		if (messageId === null) return;
		const ids = current ? [current.id] : [messageId];
		open(undefined);
		void flag(ids, { seen: false });
	}

	const markSeen = (ids: number[]) => flag(ids, { seen: true });

	/** A row's context menu: for the whole selection if the row is part of it. */
	function rowMenu(m: MessageItem): MenuEntry[] {
		const isChecked = checkedIds.has(m.id);
		const items = isChecked && checked.length > 1 ? checked : [m];
		const one = items.length === 1;
		const flagged = items.every((x) => x.flagged);
		const unseen = items.some((x) => !x.seen);
		return [
			!one && { heading: `${items.length} selected` },
			...(!one
				? []
				: rowsAreDrafts
					? [{ label: 'Edit draft', icon: PencilIcon, href: composeHref({ draft: m.id }) }]
					: [
							{
								label: 'Reply',
								icon: ReplyIcon,
								shortcut: 'R',
								href: composeHref({ reply: m.id })
							},
							{
								label: 'Reply all',
								icon: ReplyAllIcon,
								shortcut: 'A',
								href: composeHref({ reply: m.id, all: true })
							},
							{
								label: 'Forward',
								icon: ForwardIcon,
								shortcut: 'F',
								href: composeHref({ forward: m.id })
							}
						]),
			'separator',
			...moveActions(use).map((a) => ({
				label: a.label,
				icon: a.icon,
				shortcut: a.key?.toUpperCase(),
				danger: a.to === 'trash',
				onselect: () => move(a.to, items)
			})),
			{
				label: 'Move to…',
				icon: FolderInputIcon,
				shortcut: 'V',
				onselect: () => pickFolder(items)
			},
			'separator',
			{
				label: flagged ? 'Remove star' : 'Star',
				icon: StarIcon,
				shortcut: 'S',
				onselect: () => flagItems(items, !flagged)
			},
			{
				label: unseen ? 'Mark as read' : 'Mark as unread',
				icon: unseen ? MailOpenIcon : MailIcon,
				shortcut: unseen ? undefined : 'U',
				onselect: () => markItems(items, unseen)
			},
			'separator',
			isChecked
				? {
						label: one ? 'Deselect' : 'Clear selection',
						icon: CircleXIcon,
						shortcut: one ? 'X' : 'Esc',
						onselect: () => (one ? check(m, false) : checkedIds.clear())
					}
				: { label: 'Select', icon: CircleCheckIcon, shortcut: 'X', onselect: () => check(m, false) }
		];
	}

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
			c: () => void goto(composeHref({ account: accountId })),
			r: () => reply({}),
			a: () => reply({ all: true }),
			f: () => reply({ forward: true }),
			// selecting hides the search box: leave the selection to search
			'/': () => {
				checkedIds.clear();
				void tick().then(() => searchBox?.focus());
			},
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
			: `${data?.folder.unseen ? `(${data.folder.unseen}) ` : ''}${label}`} · Postis
	</title>
</svelte:head>

<svelte:window {onkeydown} />

{#if picking}
	{@const { items, from } = picking}
	<MoveDialog
		bind:open={() => true, (v) => void (v || (picking = null))}
		folderId={from}
		onpick={(to: number) => move(to, items)}
	/>
{/if}

<div class="flex h-full">
	<section
		class={[
			'flex w-full shrink-0 flex-col border-r border-line lg:w-96',
			messageId !== null && 'max-lg:hidden'
		]}
		aria-label="Messages"
	>
		<header class="grid shrink-0 gap-2 border-b border-line px-5 pt-3 pb-2.5">
			<div class="flex h-8 items-center gap-2">
				<MenuButton />
				<h1 class="truncate font-semibold">{label}</h1>
				<span class="truncate text-xs text-muted max-sm:hidden">{accountEmail}</span>
				<span class="ml-auto flex shrink-0 items-center gap-1.5 text-xs text-muted tabular-nums">
					{#if messageChanges.sending}
						<Spinner class="size-3" label="Saving changes" />
					{/if}
					{#if results}
						{results.messages.length} found
					{:else if data}
						{[data.folder.unseen && `${data.folder.unseen} unread`, `${data.folder.total} total`]
							.filter(Boolean)
							.join(' · ')}
					{/if}
				</span>
			</div>
			<!-- selection replaces search, so a selection never outlives the list it was made in -->
			{#if checked.length}
				<div
					class="-mx-2 flex h-8 items-center gap-0.5 rounded-lg bg-primary/10 pr-0.5 pl-2.5"
					role="toolbar"
					aria-label="Selected conversations"
				>
					<input
						type="checkbox"
						class="block"
						aria-label="Select all"
						checked={checked.length === list.length}
						indeterminate={checked.length < list.length}
						onchange={checkAll}
					/>
					<span class="mr-auto pl-2 text-sm text-fg tabular-nums">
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
						<StarIcon class={allFlagged ? 'fill-current text-warning' : ''} />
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
			{:else}
				<SearchBox
					bind:this={searchBox}
					href={viewHref(view)}
					placeholder="Search {data?.folder.name ?? accountEmail ?? 'account'}"
					{search}
				/>
			{/if}
		</header>
		{#if error}
			<div class="border-b border-line p-3"><Alert tone="error">{error}</Alert></div>
		{/if}
		{#if results?.failed.length}
			<div class="border-b border-line p-3">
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
					hasMore={!results && !!data?.hasMore}
					onmore={more}
					onflag={(m: MessageItem, flagged: boolean) => flagItems([m], flagged)}
					onmove={(to: MoveTarget, m: MessageItem) =>
						move(to, checkedIds.has(m.id) ? checked : [m])}
					checked={checkedIds}
					selecting={checked.length > 0}
					oncheck={check}
					menu={rowMenu}
				/>
			{:else if results}
				<p class="p-8 text-center text-sm text-muted">Nothing found</p>
			{:else if !data}
				<p class="p-8 text-center text-sm text-muted">
					Search every folder of {accountEmail ?? 'this account'}. Try from:, to:, subject:,
					is:unread, is:starred
				</p>
			{:else if !data.folder.synced}
				<p class="flex items-center justify-center gap-2 p-8 text-sm text-muted">
					<Spinner class="size-4" /> Syncing…
				</p>
			{:else}
				<p class="p-8 text-center text-sm text-muted">No messages</p>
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
						backHref={viewHref(view) + query}
						onmove={move}
						onpickfolder={() => pickFolder(opened)}
						onflag={flagMessage}
						onunread={markUnread}
						onseen={markSeen}
					/>
					{#snippet pending()}
						<div class="flex items-center justify-center gap-2 p-12 text-sm text-muted">
							<Spinner class="size-4" /> Loading message…
						</div>
					{/snippet}
					{#snippet failed(e, retry)}
						<div class="grid justify-items-center gap-3 p-12 text-center text-sm text-muted">
							<p>
								{(e as { body?: { message?: string } }).body?.message ??
									'Could not load this message.'}
							</p>
							<button class="font-medium text-link underline" onclick={retry}>Try again</button>
						</div>
					{/snippet}
				</svelte:boundary>
			{/key}
		{:else}
			<div class="grid h-full place-items-center">
				<EmptyState
					icon={MailOpenIcon}
					title="Select a message"
					description="j / k next/previous · x or Ctrl/Shift-click select · e archive · # delete · v move to · s star · u unread · c write · r reply · a reply all · f forward · / search"
				/>
			</div>
		{/if}
	</section>
</div>
