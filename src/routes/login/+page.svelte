<script lang="ts">
	import { onMount } from 'svelte';
	import {
		browserSupportsWebAuthn,
		browserSupportsWebAuthnAutofill,
		sendSignal,
		startAuthentication
	} from '@simplewebauthn/browser';
	import FingerprintIcon from '@lucide/svelte/icons/fingerprint';
	import MailIcon from '@lucide/svelte/icons/mail';
	import { page } from '$app/state';
	import { requestLoginLink, signup, signupMode } from '#lib/remote/auth.remote.js';
	import { finishPasskeyLogin, startPasskeyLogin } from '#lib/remote/passkey.remote.js';
	import { passkeyError } from '#lib/passkey.js';
	import { Alert, Button, Field, Input } from '#lib/components/ui/index.js';
	import CheckInbox from './CheckInbox.svelte';

	const to = $derived(page.url.searchParams.get('to') ?? '');
	const mode = $derived(await signupMode());

	// with open sign-up people pick; the first setup always signs up
	let chosen = $state<'login' | 'signup'>('login');
	const signingUp = $derived(mode === 'setup' || (mode === 'open' && chosen === 'signup'));
	/** How the last link went out; shows the "check your inbox" note. */
	let sent = $state<'email' | 'log' | null>(null);

	// --- passkeys ---
	let passkeysSupported = $state(false);
	let passkeyBusy = $state(false);
	let passkeyMessage = $state('');

	/**
	 * Signs in with a passkey. `autofill` waits quietly for one to be picked in the
	 * email field's suggestions; the button opens the browser's passkey dialog.
	 */
	async function passkeyLogin(autofill = false) {
		passkeyMessage = '';
		if (!autofill) passkeyBusy = true;
		let credentialID: string | undefined;
		try {
			const optionsJSON = await startPasskeyLogin();
			const response = await startAuthentication({ optionsJSON, useBrowserAutofill: autofill });
			credentialID = response.id;
			passkeyBusy = true;
			const { location } = await finishPasskeyLogin({ response, to: to || undefined });
			window.location.assign(location);
		} catch (e) {
			// an autofill request is cancelled whenever the button starts another one
			const message = passkeyError(e);
			if (message === 'unknown-passkey' && credentialID) {
				// removed here, but still saved on the device: let the device forget it
				void sendSignal({
					signalName: 'unknownCredential',
					rpID: window.location.hostname,
					credentialID
				}).catch(() => {});
				passkeyMessage = 'This passkey was removed from your login. Use a sign-in link.';
			} else if (message) passkeyMessage = message;
			passkeyBusy = false;
		}
	}

	onMount(() => {
		passkeysSupported = browserSupportsWebAuthn();
	});

	// starts the browser's passkey suggestions in the email field (sign-in only)
	$effect(() => {
		if (signingUp || sent) return;
		void browserSupportsWebAuthnAutofill().then((ok) => {
			if (ok) void passkeyLogin(true);
		});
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
				if (await submit()) sent = signup.result?.via ?? null;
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
				if (await submit()) sent = requestLoginLink.result?.via ?? null;
			})}
			class="grid gap-4 rounded-xl border border-line bg-surface p-6 shadow-xs"
		>
			{#each f.allIssues()?.filter((i) => !i.path.length) ?? [] as issue (issue.message)}
				<Alert tone="error">{issue.message}</Alert>
			{/each}
			{#if to}<input {...f.to.as('hidden', to)} />{/if}
			<Field label="Email" issues={f.email.issues()}>
				<Input {...f.email.as('email')} autocomplete="username webauthn" required />
			</Field>
			<Button type="submit" class="mt-1 w-full" disabled={!!requestLoginLink.pending}>
				<MailIcon /> Email me a sign-in link
			</Button>
		</form>

		{#if passkeysSupported}
			<div class="mt-4 grid gap-3">
				{#if passkeyMessage}<Alert tone="error">{passkeyMessage}</Alert>{/if}
				<Button
					variant="secondary"
					class="w-full"
					disabled={passkeyBusy}
					onclick={() => passkeyLogin()}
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
