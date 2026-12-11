<script lang="ts">
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import { addIdentity, removeIdentity } from '#lib/remote/accounts.remote.js';
	import { Alert, Button, Field, FormActions, Input } from '#lib/components/ui/index.js';

	type Identity = { id: string; name: string; email: string };
	let {
		account
	}: { account: { id: string; name: string; email: string; identities: Identity[] } } = $props();

	const f = addIdentity.fields;
	let removeError = $state('');

	async function remove(id: string) {
		removeError = '';
		try {
			await removeIdentity(id);
		} catch (e) {
			removeError = e instanceof Error ? e.message : 'Could not remove the address';
		}
	}
</script>

<div class="grid gap-4">
	<ul class="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
		<li class="px-3 py-2">
			<p class="truncate text-sm font-medium">{account.email}</p>
			<p class="truncate text-xs text-zinc-500">
				{account.name || 'No name'} · the account's own address, used by default
			</p>
		</li>
		{#each account.identities as identity (identity.id)}
			<li class="flex items-center gap-3 px-3 py-2">
				<div class="min-w-0 flex-1">
					<p class="truncate text-sm font-medium">{identity.email}</p>
					<p class="truncate text-xs text-zinc-500">{identity.name || account.name || 'No name'}</p>
				</div>
				<Button
					variant="ghost"
					size="icon"
					aria-label="Remove {identity.email}"
					title="Remove"
					onclick={() => remove(identity.id)}
				>
					<Trash2Icon />
				</Button>
			</li>
		{/each}
	</ul>
	{#if removeError}<Alert tone="error">{removeError}</Alert>{/if}

	<form {...addIdentity.enhance(async (form) => void (await form.submit()))} class="grid gap-4">
		<input {...f.accountId.as('hidden', account.id)} />
		{#each f.allIssues()?.filter((i) => !i.path.length) ?? [] as issue (issue.message)}
			<Alert tone="error">{issue.message}</Alert>
		{/each}
		<Field
			label="Address"
			issues={f.email.issues()}
			hint="An alias of this mailbox. Your mail server must allow sending from it."
		>
			<Input {...f.email.as('email')} autocomplete="off" required />
		</Field>
		<Field label="Name" issues={f.name.issues()} hint="Leave empty to use the account's name">
			<Input {...f.name.as('text')} placeholder={account.name} autocomplete="off" />
		</Field>
		<FormActions>
			<Button type="submit" disabled={!!addIdentity.pending}>Add address</Button>
		</FormActions>
	</form>
</div>
