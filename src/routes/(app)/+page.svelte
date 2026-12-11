<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import MailPlusIcon from '@lucide/svelte/icons/mail-plus';
	import { sidebar } from '#lib/remote/mail.remote.js';
	import { mailHref } from '#lib/paths.js';
	import { Button } from '#lib/components/ui/index.js';
	import MenuButton from '#lib/components/MenuButton.svelte';

	const accounts = $derived(await sidebar());
	const inbox = $derived(
		accounts.flatMap((a) => a.folders).find((f) => f.specialUse === '\\Inbox')
	);

	// open the first inbox as soon as the first sync has listed it
	$effect(() => {
		if (inbox) void goto(mailHref(inbox.id), { replace: true });
	});
</script>

<div class="relative grid h-full place-items-center p-6">
	<MenuButton class="absolute top-3 left-4" />
	{#if !accounts.length}
		<div class="max-w-sm text-center">
			<div
				class="mx-auto mb-4 grid size-12 place-items-center rounded-xl bg-zinc-100 text-zinc-600"
			>
				<MailPlusIcon class="size-6" />
			</div>
			<h1 class="text-lg font-semibold">Add your first mail account</h1>
			<p class="mt-2 text-sm text-zinc-500">
				Postis works with any IMAP server, including Kurir. Your mail stays on the server; Postis
				keeps a cache to make it fast.
			</p>
			<Button href={resolve('/(app)/settings')} class="mt-5">Add account</Button>
		</div>
	{:else}
		<p class="flex items-center gap-2 text-sm text-zinc-500">
			<LoaderCircleIcon class="size-4 animate-spin" /> Loading folders…
		</p>
	{/if}
</div>
