<!-- Picks a folder of the same account to move a conversation to. -->
<script lang="ts">
	import { sidebar } from '#lib/remote/mail.remote.js';
	import { Dialog, Input } from '#lib/components/ui/index.js';
	import FolderIcon from './FolderIcon.svelte';

	let {
		open = $bindable(false),
		folderId,
		onpick
	}: {
		open?: boolean;
		/** the folder the conversation is in */
		folderId: number;
		onpick: (folderId: number) => void;
	} = $props();

	let filter = $state('');

	const accounts = $derived(await sidebar());
	const folders = $derived(
		accounts.find((a) => a.folders.some((f) => f.id === folderId))?.folders ?? []
	);
	const shown = $derived.by(() => {
		const q = filter.trim().toLowerCase();
		return folders.filter((f) => f.id !== folderId && (!q || f.path.toLowerCase().includes(q)));
	});

	function pick(id: number) {
		// before closing: closing can unmount the parent's state the callback reads
		onpick(id);
		open = false;
	}
</script>

<Dialog bind:open title="Move to…">
	<form
		class="grid gap-3"
		onsubmit={(e) => {
			e.preventDefault();
			if (shown[0]) pick(shown[0].id);
		}}
	>
		<!-- svelte-ignore a11y_autofocus -->
		<Input bind:value={filter} placeholder="Filter folders" aria-label="Filter folders" autofocus />
		<ul class="-mx-2 grid max-h-80 gap-px overflow-y-auto">
			{#each shown as folder (folder.id)}
				<li>
					<button
						type="button"
						class="flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left text-sm text-fg hover:bg-raised focus:bg-raised focus:outline-none"
						style:padding-left="{0.5 + (filter ? 0 : folder.depth * 0.75)}rem"
						onclick={() => pick(folder.id)}
					>
						<FolderIcon specialUse={folder.specialUse} class="size-4 shrink-0 text-muted" />
						<span class="truncate">{filter ? folder.path : folder.name}</span>
					</button>
				</li>
			{:else}
				<li class="px-2 py-1.5 text-sm text-muted">No matching folder</li>
			{/each}
		</ul>
	</form>
</Dialog>
