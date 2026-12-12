<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import SearchIcon from '@lucide/svelte/icons/search';
	import { sidebar } from '#lib/remote/mail.remote.js';
	import { mailHref, viewHref } from '#lib/paths.js';
	import { Spinner } from '#lib/components/ui/index.js';
	import FolderIcon from './FolderIcon.svelte';
	import { drag } from './drag.js';

	const accounts = $derived(await sidebar());
	const current = $derived(Number(page.params.folder));
	/** the account whose search is open */
	const searching = $derived(
		page.route.id?.startsWith('/(app)/accounts/[account]/search') ? page.params.account : null
	);
	const linkClass = (active: boolean) => [
		'flex items-center gap-2 rounded-md py-1.5 pr-2 text-sm',
		active ? 'bg-primary/15 font-medium text-link' : 'text-fg hover:bg-line/40'
	];
	let dropTarget = $state<number | null>(null);

	/** A dragged conversation can go to another folder of its own account. */
	function canDrop(folders: { id: number }[], id: number) {
		const from = drag.current?.folderId;
		return from !== undefined && from !== id && folders.some((f) => f.id === from);
	}
</script>

<nav class="grid gap-5" aria-label="Folders">
	{#each accounts as account (account.id)}
		<section>
			<h2 class="flex items-center gap-1.5 px-2 pb-1 text-xs font-medium text-muted">
				<span class="truncate" title={account.email}>{account.email}</span>
				{#if account.status.state === 'connecting' || account.status.state === 'syncing'}
					<Spinner class="size-3 shrink-0" label="Syncing" />
				{:else if account.status.state === 'error'}
					<span title={account.status.error} class="text-danger">
						<CircleAlertIcon class="size-3.5" aria-label="Sync error: {account.status.error}" />
					</span>
				{/if}
			</h2>
			{#if account.status.state === 'error' && !account.folders.length}
				<p class="px-2 text-xs text-danger">{account.status.error}</p>
			{/if}
			<ul class="grid gap-px">
				{#each account.folders as folder (folder.id)}
					{@const active = folder.id === current}
					<li>
						<a
							href={mailHref(folder.id)}
							class={[
								linkClass(active),
								dropTarget === folder.id && 'bg-primary/15 ring-1 ring-primary/40'
							]}
							ondragover={(e) => {
								if (!canDrop(account.folders, folder.id)) return;
								e.preventDefault();
								if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
								dropTarget = folder.id;
							}}
							ondragleave={() => {
								if (dropTarget === folder.id) dropTarget = null;
							}}
							ondrop={(e) => {
								// only fires where ondragover allowed the drop
								e.preventDefault();
								dropTarget = null;
								drag.current?.move(folder.id);
							}}
							style:padding-left="{0.5 + folder.depth * 0.75}rem"
							aria-current={active ? 'page' : undefined}
						>
							<FolderIcon specialUse={folder.specialUse} class="size-4 shrink-0 text-muted" />
							<span class="truncate">{folder.name}</span>
							{#if folder.unseen && !['\\Sent', '\\Trash', '\\All'].includes(folder.specialUse ?? '')}
								<span class="ml-auto text-xs font-semibold text-link tabular-nums">
									{folder.unseen}
								</span>
							{/if}
						</a>
					</li>
				{/each}
				{#if account.folders.length}
					{@const active = searching === account.id}
					<li>
						<a
							href={viewHref({ account: account.id })}
							class={[linkClass(active), 'pl-2']}
							aria-current={active ? 'page' : undefined}
						>
							<SearchIcon class="size-4 shrink-0 text-muted" />
							<span class="truncate">Search</span>
						</a>
					</li>
				{/if}
			</ul>
		</section>
	{:else}
		<p class="px-2 text-sm text-muted">
			No mail accounts yet. <a
				class="font-medium text-link underline"
				href={resolve('/(app)/settings')}
			>
				Add one
			</a>
		</p>
	{/each}
</nav>
