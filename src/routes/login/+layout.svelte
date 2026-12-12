<script lang="ts">
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<main class="grid min-h-dvh place-items-center px-4">
	<div class="w-full max-w-sm">
		<img src="/icons/icon.svg" alt="" class="mx-auto mb-4 size-12 dark:invert" />
		{@render children()}
	</div>
</main>
