<script lang="ts">
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import { addAccount } from '#lib/remote/accounts.remote.js';
	import { Alert, Button, Field, FormActions, Input } from '#lib/components/ui/index.js';

	let { ondone }: { ondone: () => void } = $props();

	let advanced = $state(false);
	const f = addAccount.fields;
</script>

<form
	{...addAccount.enhance(async (form) => {
		if (await form.submit()) ondone();
	})}
	class="grid gap-4"
>
	{#each f.allIssues()?.filter((i) => !i.path.length) ?? [] as issue (issue.message)}
		<Alert tone="error">{issue.message}</Alert>
	{/each}
	<Field label="Email address" issues={f.email.issues()}>
		<Input {...f.email.as('email')} autocomplete="off" required />
	</Field>
	<Field label="Password" issues={f._password.issues()} hint="The password of this mailbox">
		<Input {...f._password.as('password')} autocomplete="off" required />
	</Field>
	<Field label="Your name" issues={f.name.issues()} hint="Shown to people you write to">
		<Input {...f.name.as('text')} autocomplete="name" />
	</Field>

	<button
		type="button"
		class="flex items-center gap-1 justify-self-start text-sm font-medium text-zinc-600 hover:text-zinc-900"
		aria-expanded={advanced}
		onclick={() => (advanced = !advanced)}
	>
		<ChevronDownIcon class={['size-4 transition-transform', advanced || '-rotate-90']} />
		Server settings
	</button>
	<div class={['grid gap-4 rounded-lg bg-zinc-50 p-4', !advanced && 'hidden']}>
		<p class="text-xs text-zinc-500">
			Leave empty to detect: Postis tries mail.&lt;domain&gt;, imap.&lt;domain&gt; and the domain
			itself. Ports 993/465 use TLS, 143/587 STARTTLS.
		</p>
		<div class="grid grid-cols-[1fr_6rem] gap-3">
			<Field label="IMAP server" issues={f.imapHost.issues()}>
				<Input {...f.imapHost.as('text')} placeholder="mail.example.com" />
			</Field>
			<Field label="Port" issues={f.imapPort.issues()}>
				<Input {...f.imapPort.as('number')} placeholder="993" />
			</Field>
		</div>
		<div class="grid grid-cols-[1fr_6rem] gap-3">
			<Field label="SMTP server" issues={f.smtpHost.issues()}>
				<Input {...f.smtpHost.as('text')} placeholder="same as IMAP" />
			</Field>
			<Field label="Port" issues={f.smtpPort.issues()}>
				<Input {...f.smtpPort.as('number')} placeholder="465" />
			</Field>
		</div>
		<Field label="Username" issues={f.username.issues()}>
			<Input {...f.username.as('text')} placeholder="the email address" autocomplete="off" />
		</Field>
	</div>

	<FormActions>
		<Button type="submit" disabled={!!addAccount.pending}>
			{addAccount.pending ? 'Connecting…' : 'Add account'}
		</Button>
	</FormActions>
</form>
