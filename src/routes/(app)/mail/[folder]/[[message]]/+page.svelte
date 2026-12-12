<script lang="ts">
	import { page } from '$app/state';
	import Mailbox from '#lib/components/mail/Mailbox.svelte';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();

	const folderId = $derived(Number(params.folder));
	const messageId = $derived(params.message ? Number(params.message) : null);
	const q = $derived(page.url.searchParams.get('q')?.trim() ?? '');
</script>

{#key folderId}
	<Mailbox view={{ folder: folderId }} {messageId} search={q ? { q } : null} />
{/key}
