<script lang="ts">
	import { onMount } from 'svelte';
	import {
		browserSupportsWebAuthn,
		browserSupportsWebAuthnAutofill,
		sendSignal,
		startAuthentication
	} from '@simplewebauthn/browser';
	import FingerprintIcon from '@lucide/svelte/icons/fingerprint';
	import { page } from '$app/state';
	import { getInvite, login, signup, signupMode } from '#lib/remote/auth.remote.js';
	import { finishPasskeyLogin, startPasskeyLogin } from '#lib/remote/passkey.remote.js';
	import { passkeyError } from '#lib/passkey.js';
	import { Alert, Button, Field, Input } from '#lib/components/ui/index.js';

	const token = $derived(page.url.searchParams.get('invite') ?? '');
	const to = $derived(page.url.searchParams.get('to') ?? '');
	const invite = $derived(token ? await getInvite(token) : null);
	const mode = $derived(await signupMode());

	// with open sign-up people pick; invite and first setup always sign up
	let chosen = $state<'login' | 'signup'>('login');
	const signingUp = $derived(
		mode === 'setup' || !!invite || (mode === 'open' && chosen === 'signup')
	);
	const form = $derived(signingUp ? signup : login);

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
		try {
			const optionsJSON = await startPasskeyLogin();
			const response = await startAuthentication({ optionsJSON, useBrowserAutofill: autofill });
			passkeyBusy = true;
			try {
				const { location } = await finishPasskeyLogin({ response, to: to || undefined });
				window.location.assign(location);
			} catch (e) {
				if (passkeyError(e) !== 'unknown-passkey') throw e;
				// removed here, but still saved on the device: let the device forget it
				void sendSignal({
					signalName: 'unknownCredential',
					rpID: window.location.hostname,
					credentialID: response.id
				}).catch(() => {});
				throw new Error('This passkey was removed from your login. Use your password.', {
					cause: e
				});
			}
		} catch (e) {
			// an autofill request is cancelled whenever the button starts another one
			const message = passkeyError(e);
			if (message) passkeyMessage = message;
			passkeyBusy = false;
		}
	}

	onMount(() => {
		passkeysSupported = browserSupportsWebAuthn();
	});

	// starts the browser's passkey suggestions in the email field (sign-in only)
	$effect(() => {
		if (signingUp) return;
		void browserSupportsWebAuthnAutofill().then((ok) => {
			if (ok) void passkeyLogin(true);
		});
	});

	const heading = $derived(
		mode === 'setup'
			? 'Set up Postis'
			: invite
				? 'You are invited to Postis'
				: signingUp
					? 'Create a Postis login'
					: 'Sign in to Postis'
	);
</script>

<svelte:head><title>{signingUp ? 'Sign up' : 'Sign in'} · Postis</title></svelte:head>

<div class="mb-8 text-center">
	<h1 class="text-xl font-semibold">{heading}</h1>
	{#if signingUp}
		<p class="mt-2 text-sm text-zinc-500">
			Create your Postis login. You add your mail accounts afterwards.
		</p>
	{/if}
</div>

{#if token && !invite}
	<div class="mb-4"><Alert tone="error">This invite link is no longer valid.</Alert></div>
{/if}

<form {...form} class="grid gap-4 rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
	{#each form.fields.allIssues()?.filter((i) => !i.path.length) ?? [] as issue (issue.message)}
		<Alert tone="error">{issue.message}</Alert>
	{/each}
	{#if !signingUp && to}<input {...login.fields.to.as('hidden', to)} />{/if}
	{#if signingUp}
		{#if invite}<input {...signup.fields.invite.as('hidden', token)} />{/if}
		<Field label="Name" issues={signup.fields.name.issues()}>
			<Input {...signup.fields.name.as('text')} autocomplete="name" />
		</Field>
	{/if}
	<Field label="Email" issues={form.fields.email.issues()}>
		{#if invite}
			<Input {...signup.fields.email.as('email')} value={invite.email} readonly />
		{:else}
			<Input
				{...form.fields.email.as('email')}
				autocomplete={signingUp ? 'username' : 'username webauthn'}
				required
			/>
		{/if}
	</Field>
	<Field label="Password" issues={form.fields._password.issues()}>
		<Input
			{...form.fields._password.as('password')}
			autocomplete={signingUp ? 'new-password' : 'current-password'}
			minlength={signingUp ? 10 : undefined}
			required
		/>
	</Field>
	<Button type="submit" class="mt-1 w-full" disabled={!!form.pending}>
		{signingUp ? 'Create login' : 'Sign in'}
	</Button>
</form>

{#if !signingUp && passkeysSupported}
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

{#if mode === 'open' && !invite}
	<p class="mt-4 text-center text-sm text-zinc-500">
		{signingUp ? 'Already have a login?' : 'No login yet?'}
		<button
			type="button"
			class="font-medium text-zinc-900 underline-offset-2 hover:underline"
			onclick={() => (chosen = signingUp ? 'login' : 'signup')}
		>
			{signingUp ? 'Sign in' : 'Create one'}
		</button>
	</p>
{/if}
