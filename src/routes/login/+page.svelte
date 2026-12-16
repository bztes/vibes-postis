<script lang="ts">
	import { PasskeyLogin, type Channel } from '@bztes/vibes-pwdless/client';
	import FingerprintIcon from '@lucide/svelte/icons/fingerprint';
	import MailIcon from '@lucide/svelte/icons/mail';
	import { page } from '$app/state';
	import {
		finishPasskeyLogin,
		requestLoginLink,
		signup,
		signupMode,
		startPasskeyLogin
	} from '#lib/remote/auth.remote.js';
	import { Alert, Button, Field, Input } from '#lib/components/ui/index.js';
	import CheckInbox from './CheckInbox.svelte';

	const to = $derived(page.url.searchParams.get('to') ?? '');
	const mode = $derived(await signupMode());

	// with open sign-up people pick; the first setup always signs up
	let chosen = $state<'login' | 'signup'>('login');
	const signingUp = $derived(mode === 'setup' || (mode === 'open' && chosen === 'signup'));
	/** Where the last link went; shows the "check your inbox" note. */
	let sent = $state<Channel | null>(null);

	const passkey = new PasskeyLogin({ startPasskeyLogin, finishPasskeyLogin }, { to: () => to });

	// the browser's passkey suggestions in the email field (sign-in only)
	$effect(() => {
		if (signingUp || sent) return;
		return passkey.autofill();
	});

	const heading = $derived(
		mode === 'setup' ? 'Set up Postis' : signingUp ? 'Create a Postis login' : 'Sign in to Postis'
	);
</script>

<svelte:head><title>{signingUp ? 'Sign up' : 'Sign in'} · Postis</title></svelte:head>

{#if sent}
	<CheckInbox via={sent} onback={() => (sent = null)} />
{:else}
	<div class="mb-8 text-center">
		<h1 class="text-xl font-semibold">{heading}</h1>
		<p class="mt-2 text-sm text-muted">
			{#if mode === 'setup'}
				This first login is the admin. Add a passkey next, then your mail accounts.
			{:else if signingUp}
				We email you a sign-in link. Add a passkey afterwards to sign in without one.
			{:else}
				No passwords: use a passkey or get a sign-in link by email.
			{/if}
		</p>
	</div>

	{#if signingUp}
		{@const f = signup.fields}
		<form
			{...signup.enhance(async ({ submit }) => {
				if (await submit()) sent = signup.result?.channel ?? null;
			})}
			class="grid gap-4 rounded-xl border border-line bg-surface p-6 shadow-xs"
		>
			{#each f.allIssues()?.filter((i) => !i.path.length) ?? [] as issue (issue.message)}
				<Alert tone="error">{issue.message}</Alert>
			{/each}
			{#if to}<input {...f.to.as('hidden', to)} />{/if}
			<Field label="Name" issues={f.name.issues()}>
				<Input {...f.name.as('text')} autocomplete="name" />
			</Field>
			<Field label="Email" hint="Sign-in links go here." issues={f.email.issues()}>
				<Input {...f.email.as('email')} autocomplete="email" required />
			</Field>
			<Button type="submit" class="mt-1 w-full" disabled={!!signup.pending}>
				{mode === 'setup' ? 'Create admin login' : 'Create login'}
			</Button>
		</form>
	{:else}
		{@const f = requestLoginLink.fields}
		<form
			{...requestLoginLink.enhance(async ({ submit }) => {
				if (await submit()) sent = requestLoginLink.result?.channel ?? null;
			})}
			class="grid gap-4 rounded-xl border border-line bg-surface p-6 shadow-xs"
		>
			{#each f.allIssues()?.filter((i) => !i.path.length) ?? [] as issue (issue.message)}
				<Alert tone="error">{issue.message}</Alert>
			{/each}
			{#if to}<input {...f.to.as('hidden', to)} />{/if}
			<Field label="Email" issues={f.username.issues()}>
				<Input {...f.username.as('email')} autocomplete="username webauthn" required />
			</Field>
			<Button type="submit" class="mt-1 w-full" disabled={!!requestLoginLink.pending}>
				<MailIcon /> Email me a sign-in link
			</Button>
		</form>

		{#if passkey.supported}
			<div class="mt-4 grid gap-3">
				{#if passkey.error}<Alert tone="error">{passkey.error}</Alert>{/if}
				<Button
					variant="secondary"
					class="w-full"
					disabled={passkey.pending}
					onclick={passkey.login}
				>
					<FingerprintIcon /> Sign in with a passkey
				</Button>
			</div>
		{/if}
	{/if}

	{#if mode === 'open'}
		<p class="mt-4 text-center text-sm text-muted">
			{signingUp ? 'Already have a login?' : 'No login yet?'}
			<button
				type="button"
				class="font-medium text-link underline-offset-2 hover:underline"
				onclick={() => (chosen = signingUp ? 'login' : 'signup')}
			>
				{signingUp ? 'Sign in' : 'Create one'}
			</button>
		</p>
	{/if}
{/if}
