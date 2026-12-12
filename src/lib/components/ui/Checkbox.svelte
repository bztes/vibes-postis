<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	let {
		label,
		description,
		checked = $bindable(),
		class: className,
		...rest
	}: Omit<HTMLInputAttributes, 'type'> & { label: string; description?: string } = $props();
</script>

<label class={['flex cursor-pointer items-start gap-2.5', className]}>
	<input
		type="checkbox"
		class="mt-0.5"
		bind:checked
		{...rest}
	/>
	<span class="grid gap-0.5">
		<span class="text-sm font-medium text-fg">{label}</span>
		{#if description}<span class="text-xs text-muted">{description}</span>{/if}
	</span>
</label>
