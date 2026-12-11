<script lang="ts">
	import { resolve } from '$app/paths';
	import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
	import { getFilters } from '#lib/remote/filters.remote.js';
	import { Alert } from '#lib/components/ui/index.js';
	import MenuButton from '#lib/components/MenuButton.svelte';
	import RulesEditor from './RulesEditor.svelte';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();

	const data = $derived(await getFilters(params.account));
</script>

<svelte:head><title>Filters · Postis</title></svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto grid max-w-2xl gap-6 px-4 py-6 sm:px-6 sm:py-8">
		<div>
			<a
				href={resolve('/(app)/settings')}
				class="mb-2 inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900"
			>
				<ArrowLeftIcon class="size-4" /> Settings
			</a>
			<h1 class="flex items-center gap-2 text-xl font-semibold">
				<MenuButton /> Filters and vacation reply
			</h1>
			<p class="mt-1 text-sm text-zinc-500">
				{data.account.email} · These run on your mail server, so they work even when Postis is closed.
			</p>
		</div>

		{#if data.ok}
			{#key data.account.id}
				<RulesEditor {data} />
			{/key}
		{:else}
			<Alert tone="error">{data.error}</Alert>
		{/if}
	</div>
</div>
