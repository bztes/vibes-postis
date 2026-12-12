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
	import { ContextMenu, button } from '#lib/components/ui/index.js';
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

	/** `bg-raised` equals the sidebar's background in light mode, so these hover to the line color */
	const iconButton =
		'grid size-8 place-items-center rounded-md text-muted hover:bg-line/70 hover:text-fg';
</script>

<svelte:window {onkeydown} />

<ContextMenu />

<div class="flex h-dvh overflow-hidden">
	{#if nav.open}
		<button
			class="fixed inset-0 z-30 bg-black/40 md:hidden"
			aria-label="Close folders"
			tabindex="-1"
			onclick={() => (nav.open = false)}
		></button>
	{/if}
	<aside
		class={[
			'flex w-60 shrink-0 flex-col border-r border-line bg-bg',
			'max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:w-72 max-md:shadow-xl max-md:transition-transform',
			!nav.open && 'max-md:invisible max-md:-translate-x-full'
		]}
	>
		<div class="flex h-14 items-center gap-2 px-4">
			<a href={resolve('/(app)')} class="flex flex-1 items-center gap-2 font-semibold">
				<img src="/icons/icon.svg" alt="" class="size-7 dark:invert" />
				<span class="tracking-tight">Postis</span>
			</a>
			<button
				class={[iconButton, '-mr-1.5 md:hidden']}
				aria-label="Close folders"
				onclick={() => (nav.open = false)}
			>
				<XIcon class="size-4" />
			</button>
		</div>
		<div class="px-3 pb-1">
			<a href={composeHref()} class={button({ class: 'w-full' })} title="Write a message (c)">
				<PenSquareIcon /> Write
			</a>
		</div>
		<div class="flex-1 overflow-y-auto px-2 py-2">
			<svelte:boundary>
				<Sidebar />
				{#snippet pending()}
					<p class="px-2 text-sm text-muted">Loading…</p>
				{/snippet}
				{#snippet failed(error, retry)}
					<div class="px-2 text-sm text-danger">
						Could not load folders.
						<button class="underline" onclick={retry}>Retry</button>
						<span class="sr-only">{String(error)}</span>
					</div>
				{/snippet}
			</svelte:boundary>
		</div>
		<div class="flex items-center gap-1 border-t border-line px-2 py-2">
			<span class="min-w-0 flex-1 truncate px-2 text-xs text-muted" title={me.email}>
				{me.name || me.email}
			</span>
			{#if me.role === 'admin'}
				<a href={resolve('/(app)/admin')} class={iconButton} aria-label="Admin" title="Admin">
					<ShieldIcon class="size-4" />
				</a>
			{/if}
			<a
				href={resolve('/(app)/settings')}
				class={iconButton}
				aria-label="Settings"
				title="Settings"
			>
				<SettingsIcon class="size-4" />
			</a>
			<form {...logout}>
				<button class={iconButton} aria-label="Sign out" title="Sign out">
					<LogOutIcon class="size-4" />
				</button>
			</form>
		</div>
	</aside>
	<main class="min-w-0 flex-1 bg-surface">
		{@render children()}
	</main>
</div>
