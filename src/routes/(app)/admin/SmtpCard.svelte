<!-- Admin: the mail server for sign-in links and confirmation codes. -->
<script lang="ts">
	import { getSmtp, saveSmtp, verifySmtp } from '#lib/remote/smtp.remote.js';
	import {
		Alert,
		Button,
		Card,
		Field,
		FormActions,
		Input,
		Segmented
	} from '#lib/components/ui/index.js';

	const saved = $derived(await getSmtp());

	/** The form (deeply reactive), reset to the saved settings whenever they change. */
	const smtp = $derived.by(() => {
		const form = $state(
			saved ?? { host: '', port: 465, secure: true, username: '', password: '', from: '' }
		);
		return form;
	});

	const ENCRYPTION = [
		{ value: 'tls', label: 'TLS (port 465)' },
		{ value: 'starttls', label: 'STARTTLS (port 587)' }
	] as const;

	let busy = $state<'save' | 'verify' | 'remove' | null>(null);
	let status = $state<{ tone: 'success' | 'error'; text: string } | null>(null);

	const actions = {
		verify: async () => {
			await verifySmtp($state.snapshot(smtp));
			return 'Connected and signed in.';
		},
		save: async () => {
			await saveSmtp($state.snapshot(smtp));
			return 'Saved. Sign-in links are now sent by email.';
		},
		remove: async () => {
			await saveSmtp(null);
			return 'Removed. Sign-in links go to the server log again.';
		}
	};

	async function run(kind: keyof typeof actions) {
		busy = kind;
		status = null;
		try {
			status = { tone: 'success', text: await actions[kind]() };
		} catch (e) {
			status = { tone: 'error', text: e instanceof Error ? e.message : String(e) };
		} finally {
			busy = null;
		}
	}

	function submit(e: SubmitEvent) {
		e.preventDefault();
		void run('save');
	}
</script>

<Card
	title="Email"
	description="Mail server for sign-in links and confirmation codes. Without one, they go to the server log."
>
	<form class="grid gap-4" onsubmit={submit}>
		<div class="grid grid-cols-[1fr_6rem] gap-3">
			<Field label="SMTP host">
				<Input bind:value={smtp.host} placeholder="smtp.example.com" required />
			</Field>
			<Field label="Port">
				<Input
					bind:value={smtp.port}
					oninput={() => {
						// the usual pairing: 465 = TLS, 587 = STARTTLS
						if (smtp.port === 465) smtp.secure = true;
						else if (smtp.port === 587) smtp.secure = false;
					}}
					type="number"
					min={1}
					max={65535}
					required
				/>
			</Field>
		</div>
		<div class="grid gap-1.5">
			<span class="text-sm font-medium">Encryption</span>
			<Segmented
				label="Encryption"
				class="justify-self-start"
				options={ENCRYPTION}
				value={smtp.secure ? 'tls' : 'starttls'}
				onchange={(v) => {
					smtp.secure = v === 'tls';
					smtp.port = smtp.secure ? 465 : 587;
				}}
			/>
			<span class="text-xs text-muted">
				{smtp.secure
					? 'Encrypted from the first byte.'
					: 'Starts in plain text and switches to TLS before signing in (required with a username).'}
			</span>
		</div>
		<div class="grid gap-3 sm:grid-cols-2">
			<Field label="Username" hint="Optional">
				<Input bind:value={smtp.username} autocomplete="off" placeholder="noreply@example.com" />
			</Field>
			<Field label="Password">
				<Input bind:value={smtp.password} type="password" autocomplete="new-password" />
			</Field>
		</div>
		<Field label="Sender" hint="Must be an address the login may send as.">
			<Input bind:value={smtp.from} placeholder="Postis <noreply@example.com>" required />
		</Field>
		{#if status}<Alert tone={status.tone}>{status.text}</Alert>{/if}
		<FormActions>
			{#if saved}
				<Button
					type="button"
					variant="danger-ghost"
					disabled={!!busy}
					onclick={() => run('remove')}
				>
					Remove
				</Button>
			{/if}
			<Button type="button" variant="secondary" disabled={!!busy} onclick={() => run('verify')}>
				Test connection
			</Button>
			<Button type="submit" disabled={!!busy}>Save</Button>
		</FormActions>
	</form>
</Card>
