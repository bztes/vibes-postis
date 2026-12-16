<script lang="ts">
	import { getMe } from '#lib/remote/auth.remote.js';
	import MenuButton from '#lib/components/MenuButton.svelte';
	import SmtpCard from './SmtpCard.svelte';
	import Users from './Users.svelte';

	const me = $derived(await getMe());
</script>

<svelte:head><title>Admin · Postis</title></svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto grid max-w-2xl gap-6 px-4 py-6 sm:px-6 sm:py-8">
		<h1 class="flex items-center gap-2 text-xl font-semibold"><MenuButton /> Admin</h1>
		{#if me.role === 'admin'}
			<Users meId={me.id} />
			<SmtpCard />
		{:else}
			<p class="text-sm text-muted">Only admins can see this page.</p>
		{/if}
	</div>
</div>
