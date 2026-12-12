<script lang="ts">
	import { goto } from '$app/navigation';
	import SearchIcon from '@lucide/svelte/icons/search';
	import XIcon from '@lucide/svelte/icons/x';

	let {
		href,
		placeholder,
		search
	}: {
		/** the list being searched, without a query */
		href: string;
		placeholder: string;
		search: { q: string } | null;
	} = $props();

	// follows the URL, editable in between
	let text = $derived(search?.q ?? '');
	let input = $state<HTMLInputElement>();

	export function focus() {
		input?.focus();
		input?.select();
	}

	function submit(e: SubmitEvent) {
		e.preventDefault();
		const q = text.trim();
		if (!q) return clear();
		const params = new URLSearchParams({ q });
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved path + query string
		void goto(`${href}?${params}`);
	}

	function clear() {
		text = '';
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved path
		void goto(href);
	}
</script>

<form role="search" onsubmit={submit}>
	<div class="relative">
		<SearchIcon class="pointer-events-none absolute top-2 left-2.5 size-4 text-muted" />
		<input
			bind:this={input}
			bind:value={text}
			type="search"
			{placeholder}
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
</form>
