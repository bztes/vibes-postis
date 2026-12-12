<script module lang="ts">
	import { tv } from 'tailwind-variants';

	export const field = tv({
		slots: {
			root: 'grid content-start gap-1.5',
			label: 'text-sm font-medium text-fg',
			hint: 'text-xs text-muted',
			issue: 'text-xs font-medium text-danger'
		}
	});
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		label,
		hint,
		issues,
		class: className,
		children
	}: {
		label: string;
		hint?: string;
		issues?: { message: string }[];
		class?: string;
		children: Snippet;
	} = $props();

	const s = field();
</script>

<label class={s.root({ class: className })}>
	<span class={s.label()}>{label}</span>
	{@render children()}
	{#each issues ?? [] as issue (issue.message)}
		<span class={s.issue()}>{issue.message}</span>
	{:else}
		{#if hint}<span class={s.hint()}>{hint}</span>{/if}
	{/each}
</label>
