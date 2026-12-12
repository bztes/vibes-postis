<!-- Test fixture for ContextMenu.svelte.spec.ts -->
<script lang="ts">
	import ContextMenu from './ContextMenu.svelte';
	import { contextmenu } from './context-menu.svelte.js';

	let {
		onselect,
		onwindowkey
	}: { onselect: (what: string) => void; onwindowkey: (key: string) => void } = $props();
</script>

<svelte:window onkeydown={(e: KeyboardEvent) => onwindowkey(e.key)} />

<button
	type="button"
	{@attach contextmenu(() => [
		{ heading: 'Row' },
		{ label: 'Archive', onselect: () => onselect('archive') },
		false,
		'separator',
		{ label: 'Delete', danger: true, onselect: () => onselect('delete') }
	])}
>
	Target
</button>

<ContextMenu />
