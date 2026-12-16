<!--
	"Confirm it's you" before a security change: with one of your passkeys or a code sent by email.
	The session counts as confirmed for 10 minutes.
-->
<script lang="ts">
	import { ConfirmIdentity } from '@bztes/vibes-pwdless/client';
	import FingerprintIcon from '@lucide/svelte/icons/fingerprint';
	import MailIcon from '@lucide/svelte/icons/mail';
	import ShieldCheckIcon from '@lucide/svelte/icons/shield-check';
	import {
		confirmWithCode,
		finishPasskeyConfirm,
		getPasskeys,
		sendConfirmCode,
		startPasskeyConfirm
	} from '#lib/remote/auth.remote.js';
	import { Alert, Button, Field, FormActions, Input } from '#lib/components/ui/index.js';

	let { onconfirmed, oncancel }: { onconfirmed: () => void; oncancel?: () => void } = $props();

	/** Offer "Use a passkey" (the user has one). */
	const passkey = $derived((await getPasskeys()).length > 0);

	const confirm = new ConfirmIdentity(
		{ startPasskeyConfirm, finishPasskeyConfirm, sendConfirmCode, confirmWithCode },
		{ onconfirmed: () => onconfirmed() }
	);
</script>

<div class="grid gap-4">
	<p class="text-sm text-muted">
		For your safety, confirm it’s you first. You won’t be asked again for 10 minutes.
	</p>

	{#if confirm.sentOn}
		<form class="grid gap-4" onsubmit={confirm.submitCode}>
			<Field
				label="Code"
				hint={confirm.sentOn === 'email'
					? 'We emailed you a 6-digit code.'
					: 'Postis can’t send email yet, so the code is in the server log.'}
			>
				<Input
					bind:value={confirm.code}
					autocomplete="one-time-code"
					inputmode="numeric"
					placeholder="123456"
					maxlength={7}
					class="font-mono tracking-widest"
					required
				/>
			</Field>
			{#if confirm.error}<Alert tone="error">{confirm.error}</Alert>{/if}
			<FormActions>
				<Button
					type="button"
					variant="ghost"
					disabled={confirm.pending === 'send'}
					onclick={confirm.sendCode}
				>
					Send a new code
				</Button>
				<Button type="submit" disabled={confirm.pending === 'code'}>
					<ShieldCheckIcon /> Confirm
				</Button>
			</FormActions>
		</form>
	{:else}
		<div class="grid gap-2">
			{#if passkey}
				<Button disabled={confirm.pending === 'passkey'} onclick={confirm.withPasskey}>
					<FingerprintIcon /> Use a passkey
				</Button>
			{/if}
			<Button
				variant={passkey ? 'secondary' : 'primary'}
				disabled={confirm.pending === 'send'}
				onclick={confirm.sendCode}
			>
				<MailIcon /> Email me a code
			</Button>
		</div>
		{#if confirm.error}<Alert tone="error">{confirm.error}</Alert>{/if}
		{#if oncancel}
			<FormActions>
				<Button variant="secondary" onclick={oncancel}>Cancel</Button>
			</FormActions>
		{/if}
	{/if}
</div>
