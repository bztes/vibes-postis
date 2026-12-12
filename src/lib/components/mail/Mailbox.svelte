<script lang="ts">
	import { goto } from '$app/navigation';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import MailOpenIcon from '@lucide/svelte/icons/mail-open';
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
	import { Alert } from '#lib/components/ui/index.js';
	import MenuButton from '#lib/components/MenuButton.svelte';
	import Conversation from './Conversation.svelte';
	import MessageList from './MessageList.svelte';
	import MoveDialog from './MoveDialog.svelte';
	import SearchBox from './SearchBox.svelte';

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
	const isDrafts = $derived(data.folder.specialUse === '\\Drafts');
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
	let picking = $state(false);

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
	 * Archive/delete/move a conversation (the open one by default). If it is the
	 * open one, go to the next right away, then tell the server.
	 */
	function move(to: MoveTarget, item: MessageItem | null = current) {
		// already archived (Gmail's All Mail counts as the archive)
		const use = data.folder.specialUse;
		if (to === 'archive' && (use === '\\Archive' || use === '\\All')) return;
		const ids = item?.ids ?? (messageId !== null ? [messageId] : []);
		if (!ids.length) return;
		if (messageId !== null && ids.includes(messageId)) {
			const next = list[index + 1] ?? list[index - 1];
			open(index >= 0 ? next?.id : undefined, true);
		}
		void run(() => moveTo({ ids, to }));
	}

	/** Opens the folder picker for the open conversation. */
	function pickFolder() {
		if (messageId !== null) picking = true;
	}

	/** Starring a conversation stars its newest message; unstarring clears them all. */
	function flagItem(m: MessageItem, flagged: boolean) {
		void run(() => setFlags({ ids: flagged ? [m.id] : m.ids, flagged }));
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
			e: () => move('archive'),
			'#': () => move('trash'),
			Delete: () => move('trash'),
			v: pickFolder,
			s: () => void (current && flagItem(current, !current.flagged)),
			u: markUnread,
			c: () => void goto(composeHref({ account: data.folder.accountId })),
			r: () => reply({}),
			a: () => reply({ all: true }),
			f: () => reply({ forward: true }),
			'/': () => searchBox?.focus(),
			Escape: () => messageId !== null && open(undefined)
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
	<MoveDialog bind:open={picking} folderId={current?.folderId ?? folderId} onpick={move} />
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
					onflag={flagItem}
					onmove={move}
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
						onpickfolder={pickFolder}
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
						j / k next/previous · e archive · # delete · v move to · s star · u unread · c write · r
						reply · a reply all · f forward · / search
					</p>
				</div>
			</div>
		{/if}
	</section>
</div>
