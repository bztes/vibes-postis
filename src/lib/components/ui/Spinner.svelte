<script lang="ts">
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';

	let { class: className, label }: { class?: string; label?: string } = $props();
</script>

<LoaderCircleIcon
	class={['animate-spin', className]}
	role={label ? 'status' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
/>
