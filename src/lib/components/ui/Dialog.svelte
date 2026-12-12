<script lang="ts">
	import type { Snippet } from 'svelte';
	import XIcon from '@lucide/svelte/icons/x';

	let {
		open = $bindable(false),
		title,
		description,
		size = 'md',
		footer,
		children
	}: {
		open?: boolean;
		title: string;
		description?: string;
		size?: 'sm' | 'md' | 'lg';
		/** buttons pinned below the scrolling body */
		footer?: Snippet;
		children: Snippet;
	} = $props();

	const widths = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-2xl' };
</script>

<dialog
	{@attach (node: HTMLDialogElement) => {
		if (open && !node.open) node.showModal();
		if (!open && node.open) node.close();
	}}
	onclose={() => (open = false)}
	class={[
		'm-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] flex-col overflow-hidden rounded-xl border border-line bg-surface p-0 text-fg shadow-xl open:flex open:animate-slide-up',
		widths[size]
	]}
>
	{#if open}
		<div class="flex items-start justify-between gap-4 px-5 pt-5">
			<div>
				<h2 class="text-base font-semibold">{title}</h2>
				{#if description}<p class="mt-1 text-sm text-muted">{description}</p>{/if}
			</div>
			<button
				type="button"
				class="-m-1 rounded-md p-1 text-muted hover:bg-raised hover:text-fg"
				onclick={() => (open = false)}
				aria-label="Close"
			>
				<XIcon class="size-4" />
			</button>
		</div>
		<div class="overflow-y-auto overscroll-contain p-5">
			{@render children()}
		</div>
		{#if footer}
			<footer class="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">
				{@render footer()}
			</footer>
		{/if}
	{/if}
</dialog>
