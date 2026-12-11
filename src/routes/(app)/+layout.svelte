<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import PenSquareIcon from '@lucide/svelte/icons/square-pen';
	import XIcon from '@lucide/svelte/icons/x';
	import LogOutIcon from '@lucide/svelte/icons/log-out';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import ShieldIcon from '@lucide/svelte/icons/shield';
	import { getMe, logout } from '#lib/remote/auth.remote.js';
	import Sidebar from '#lib/components/mail/Sidebar.svelte';
	import { Nav, setNav } from '#lib/components/nav.svelte.js';
	import { composeHref } from '#lib/paths.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// small screens: the sidebar is a drawer that closes after choosing something
	// (set before the first await, or children don't see it)
	const nav = setNav(new Nav());
	afterNavigate(() => (nav.open = false));

	// redirects to /login when not signed in
	const me = $derived(await getMe());

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && nav.open) nav.open = false;
	}
</script>

<svelte:window {onkeydown} />

<div class="flex h-dvh overflow-hidden">
	{#if nav.open}
		<button
			class="fixed inset-0 z-30 bg-zinc-900/30 md:hidden"
			aria-label="Close folders"
			tabindex="-1"
			onclick={() => (nav.open = false)}
		></button>
	{/if}
	<aside
		class={[
			'flex w-60 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50',
			'max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:w-72 max-md:shadow-xl max-md:transition-transform',
			!nav.open && 'max-md:invisible max-md:-translate-x-full'
		]}
	>
		<div class="flex h-14 items-center gap-2 px-4">
			<a href={resolve('/(app)')} class="flex flex-1 items-center gap-2 font-semibold">
				<img src="/icons/icon.svg" alt="" class="size-7" />
				<span class="tracking-tight">Postis</span>
			</a>
			<button
				class="-mr-1.5 grid size-8 place-items-center rounded-md text-zinc-500 hover:bg-zinc-200/60 md:hidden"
				aria-label="Close folders"
				onclick={() => (nav.open = false)}
			>
				<XIcon class="size-4" />
			</button>
		</div>
		<div class="px-3 pb-1">
			<a
				href={composeHref()}
				class="flex h-9 items-center justify-center gap-2 rounded-lg bg-zinc-900 text-sm font-medium text-white shadow-sm hover:bg-zinc-700"
				title="Write a message (c)"
			>
				<PenSquareIcon class="size-4" /> Write
			</a>
		</div>
		<div class="flex-1 overflow-y-auto px-2 py-2">
			<svelte:boundary>
				<Sidebar />
				{#snippet pending()}
					<p class="px-2 text-sm text-zinc-400">Loading…</p>
				{/snippet}
				{#snippet failed(error, retry)}
					<div class="px-2 text-sm text-rose-600">
						Could not load folders.
						<button class="underline" onclick={retry}>Retry</button>
						<span class="sr-only">{String(error)}</span>
					</div>
				{/snippet}
			</svelte:boundary>
		</div>
		<div class="flex items-center gap-1 border-t border-zinc-200 px-2 py-2">
			<span class="min-w-0 flex-1 truncate px-2 text-xs text-zinc-500" title={me.email}>
				{me.name || me.email}
			</span>
			{#if me.role === 'admin'}
				<a
					href={resolve('/(app)/admin')}
					class="grid size-8 place-items-center rounded-md text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-900"
					aria-label="Admin"
					title="Admin"
				>
					<ShieldIcon class="size-4" />
				</a>
			{/if}
			<a
				href={resolve('/(app)/settings')}
				class="grid size-8 place-items-center rounded-md text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-900"
				aria-label="Settings"
				title="Settings"
			>
				<SettingsIcon class="size-4" />
			</a>
			<form {...logout}>
				<button
					class="grid size-8 place-items-center rounded-md text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-900"
					aria-label="Sign out"
					title="Sign out"
				>
					<LogOutIcon class="size-4" />
				</button>
			</form>
		</div>
	</aside>
	<main class="min-w-0 flex-1 bg-white">
		{@render children()}
	</main>
</div>
