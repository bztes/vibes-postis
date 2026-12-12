<script lang="ts">
	import { goto } from '$app/navigation';
	import SearchIcon from '@lucide/svelte/icons/search';
	import XIcon from '@lucide/svelte/icons/x';
	import { mailHref } from '#lib/paths.js';

	let {
		folderId,
		folderName,
		search
	}: {
		folderId: number;
		folderName: string;
		search: { q: string; all: boolean } | null;
	} = $props();

	// follows the URL, editable in between
	let text = $derived(search?.q ?? '');
	let all = $derived(search?.all ?? false);
	let input = $state<HTMLInputElement>();

	export function focus() {
		input?.focus();
		input?.select();
	}

	function submit(e: SubmitEvent) {
		e.preventDefault();
		const q = text.trim();
		if (!q) return clear();
		const params = new URLSearchParams({ q, ...(all ? { all: '' } : {}) });
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved path + query string
		void goto(`${mailHref(folderId)}?${params}`);
	}

	function clear() {
		text = '';
		void goto(mailHref(folderId));
	}
</script>

<form role="search" onsubmit={submit} class="grid gap-1.5">
	<div class="relative">
		<SearchIcon class="pointer-events-none absolute top-2 left-2.5 size-4 text-muted" />
		<input
			bind:this={input}
			bind:value={text}
			type="search"
			placeholder="Search {all ? 'all folders' : folderName}"
			aria-label="Search"
			title="Search (/). Try from:, to:, subject:, is:unread, is:starred"
			class="block h-8 w-full rounded-lg border border-line bg-raised pr-8 pl-8 text-sm placeholder:text-muted/70 focus:border-ring focus:bg-surface focus:ring-3 focus:ring-ring/20 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
			onkeydown={(e) => e.key === 'Escape' && (search ? clear() : input?.blur())}
		/>
		{#if text || search}
			<button
				type="button"
				class="absolute top-1 right-1 grid size-6 place-items-center rounded text-muted hover:text-fg"
				aria-label="Clear search"
				onclick={clear}
			>
				<XIcon class="size-3.5" />
			</button>
		{/if}
	</div>
	{#if text || search}
		<label class="flex items-center gap-1.5 text-xs text-muted">
			<input
				type="checkbox"
				bind:checked={all}
				class="size-3.5 rounded-sm"
				onchange={(e) => e.currentTarget.form?.requestSubmit()}
			/>
			All folders and accounts
		</label>
	{/if}
</form>
