<!-- After a sign-in link went out: where to find it. -->
<script lang="ts">
	import type { Channel } from '@bztes/vibes-pwdless/client';
	import MailCheckIcon from '@lucide/svelte/icons/mail-check';
	import { Button } from '#lib/components/ui/index.js';

	let { via, onback }: { via: Channel; onback: () => void } = $props();
</script>

<div
	class="grid justify-items-center gap-3 rounded-xl border border-line bg-surface p-6 text-center shadow-xs"
>
	<MailCheckIcon class="size-8 text-success" />
	<h1 class="text-lg font-semibold">Check your inbox</h1>
	<p class="text-sm text-muted">
		{#if via === 'email'}
			If the login exists, a sign-in link is on its way. It works once and expires in 15 minutes.
		{:else}
			Postis can’t send email yet (no mail server under Admin). If the login exists, the sign-in
			link is in the server log: <code class="text-xs">docker compose logs postis</code>.
		{/if}
	</p>
	<Button variant="ghost" size="sm" onclick={onback}>Back</Button>
</div>
