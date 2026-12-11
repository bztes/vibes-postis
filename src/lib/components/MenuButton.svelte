<!-- Opens the sidebar on small screens; hidden where the sidebar is always shown. -->
<script lang="ts">
	import MenuIcon from '@lucide/svelte/icons/menu';
	import { getNav } from './nav.svelte.js';

	let { class: className = '' }: { class?: string } = $props();
	const nav = getNav();
</script>

<button
	type="button"
	class={[
		'-ml-1.5 grid size-8 shrink-0 place-items-center rounded-md text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 md:hidden',
		className
	]}
	aria-label="Open folders"
	aria-expanded={nav.open}
	onclick={() => (nav.open = true)}
>
	<MenuIcon class="size-5" />
</button>
