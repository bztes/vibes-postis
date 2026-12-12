<script lang="ts">
	import CopyIcon from '@lucide/svelte/icons/copy';
	import CheckIcon from '@lucide/svelte/icons/check';
	import Button from './Button.svelte';

	let { value, label = 'Copy' }: { value: string; label?: string } = $props();
	let copied = $state(false);

	async function copy() {
		await navigator.clipboard.writeText(value);
		copied = true;
		setTimeout(() => (copied = false), 1500);
	}
</script>

<Button
	type="button"
	variant="ghost"
	size="icon-xs"
	onclick={copy}
	aria-label={label}
	title={label}
>
	{#if copied}
		<CheckIcon class="text-success" />
	{:else}
		<CopyIcon />
	{/if}
</Button>
