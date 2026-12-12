<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import MailPlusIcon from '@lucide/svelte/icons/mail-plus';
	import { sidebar } from '#lib/remote/mail.remote.js';
	import { mailHref } from '#lib/paths.js';
	import { Button, EmptyState, Spinner } from '#lib/components/ui/index.js';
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
		<EmptyState
			icon={MailPlusIcon}
			title="Add your first mail account"
			description="Postis works with any IMAP server, including Kurir. Your mail stays on the server; Postis keeps a cache to make it fast."
		>
			<Button href={resolve('/(app)/settings')}>Add account</Button>
		</EmptyState>
	{:else}
		<p class="flex items-center gap-2 text-sm text-muted">
			<Spinner class="size-4" /> Loading folders…
		</p>
	{/if}
</div>
