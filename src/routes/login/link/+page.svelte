<script lang="ts">
	import LogInIcon from '@lucide/svelte/icons/log-in';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { useLoginLink } from '#lib/remote/auth.remote.js';
	import { Alert, Button } from '#lib/components/ui/index.js';

	const token = $derived(page.url.searchParams.get('token') ?? '');
</script>

<svelte:head><title>Sign in · Postis</title></svelte:head>

<div class="mb-8 text-center">
	<h1 class="text-xl font-semibold">Sign in to Postis</h1>
	<p class="mt-2 text-sm text-muted">Continue to sign in with your sign-in link.</p>
</div>

<!-- a button instead of signing in right away: mail scanners open links too -->
<form {...useLoginLink} class="grid gap-4 rounded-xl border border-line bg-surface p-6 shadow-xs">
	{#each useLoginLink.fields.allIssues() ?? [] as issue (issue.message)}
		<Alert tone="error">{issue.message}</Alert>
	{/each}
	<input {...useLoginLink.fields.token.as('hidden', token)} />
	<Button type="submit" class="w-full" disabled={!!useLoginLink.pending}>
		<LogInIcon /> Sign in
	</Button>
</form>

<p class="mt-4 text-center text-sm">
	<a href={resolve('/login')} class="font-medium text-link underline-offset-2 hover:underline">
		Ask for a new link
	</a>
</p>
