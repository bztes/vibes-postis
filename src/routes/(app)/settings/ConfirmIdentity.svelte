<!--
	"Confirm it's you" before a security change: with one of your passkeys or a code sent by email.
	The session counts as confirmed for 10 minutes.
-->
<script lang="ts">
	import { startAuthentication } from '@simplewebauthn/browser';
	import FingerprintIcon from '@lucide/svelte/icons/fingerprint';
	import MailIcon from '@lucide/svelte/icons/mail';
	import ShieldCheckIcon from '@lucide/svelte/icons/shield-check';
	import { confirmWithCode, sendConfirmCode } from '#lib/remote/auth.remote.js';
	import {
		finishPasskeyConfirm,
		getPasskeys,
		startPasskeyConfirm
	} from '#lib/remote/passkey.remote.js';
	import { passkeyError } from '#lib/passkey.js';
	import { Alert, Button, Field, FormActions, Input } from '#lib/components/ui/index.js';

	let { onconfirmed, oncancel }: { onconfirmed: () => void; oncancel?: () => void } = $props();

	/** Offer "Use a passkey" (the user has one). */
	const passkey = $derived((await getPasskeys()).length > 0);

	let busy = $state<'passkey' | 'send' | 'code' | null>(null);
	let message = $state('');
	let sentVia = $state<'email' | 'log' | null>(null);
	let code = $state('');

	async function run(kind: NonNullable<typeof busy>, action: () => Promise<void>) {
		busy = kind;
		message = '';
		try {
			await action();
		} catch (e) {
			message = passkeyError(e) ?? '';
		} finally {
			busy = null;
		}
	}

	const withPasskey = () =>
		run('passkey', async () => {
			const optionsJSON = await startPasskeyConfirm();
			const response = await startAuthentication({ optionsJSON });
			await finishPasskeyConfirm(response);
			onconfirmed();
		});

	const sendCode = () =>
		run('send', async () => {
			sentVia = (await sendConfirmCode()).via;
			code = '';
		});

	function checkCode(e: SubmitEvent) {
		e.preventDefault();
		void run('code', async () => {
			await confirmWithCode(code);
			onconfirmed();
		});
	}
</script>

<div class="grid gap-4">
	<p class="text-sm text-muted">
		For your safety, confirm it’s you first. You won’t be asked again for 10 minutes.
	</p>

	{#if sentVia}
		<form class="grid gap-4" onsubmit={checkCode}>
			<Field
				label="Code"
				hint={sentVia === 'email'
					? 'We emailed you a 6-digit code.'
					: 'Postis can’t send email yet, so the code is in the server log.'}
			>
				<Input
					bind:value={code}
					autocomplete="one-time-code"
					inputmode="numeric"
					placeholder="123456"
					maxlength={7}
					class="font-mono tracking-widest"
					required
				/>
			</Field>
			{#if message}<Alert tone="error">{message}</Alert>{/if}
			<FormActions>
				<Button type="button" variant="ghost" disabled={busy === 'send'} onclick={sendCode}>
					Send a new code
				</Button>
				<Button type="submit" disabled={busy === 'code'}><ShieldCheckIcon /> Confirm</Button>
			</FormActions>
		</form>
	{:else}
		<div class="grid gap-2">
			{#if passkey}
				<Button disabled={busy === 'passkey'} onclick={withPasskey}>
					<FingerprintIcon /> Use a passkey
				</Button>
			{/if}
			<Button
				variant={passkey ? 'secondary' : 'primary'}
				disabled={busy === 'send'}
				onclick={sendCode}
			>
				<MailIcon /> Email me a code
			</Button>
		</div>
		{#if message}<Alert tone="error">{message}</Alert>{/if}
		{#if oncancel}
			<FormActions>
				<Button variant="secondary" onclick={oncancel}>Cancel</Button>
			</FormActions>
		{/if}
	{/if}
</div>
