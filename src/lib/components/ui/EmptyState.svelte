<script lang="ts">
	import type { Component, Snippet } from 'svelte';

	let {
		icon: Icon,
		title,
		description,
		children
	}: { icon?: Component; title: string; description?: string; children?: Snippet } = $props();
</script>

<div class="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
	{#if Icon}
		<div class="grid size-12 place-items-center rounded-full bg-raised text-muted">
			<Icon class="size-5" />
		</div>
	{/if}
	<div>
		<h2 class="font-semibold text-fg">{title}</h2>
		{#if description}<p class="mt-1 max-w-sm text-sm text-muted">{description}</p>{/if}
	</div>
	{#if children}<div class="mt-1 flex gap-2">{@render children()}</div>{/if}
</div>
