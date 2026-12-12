<script lang="ts">
	import { resolve } from '$app/paths';
	import AtSignIcon from '@lucide/svelte/icons/at-sign';
	import FunnelIcon from '@lucide/svelte/icons/funnel';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import { listAccounts, removeAccount } from '#lib/remote/accounts.remote.js';
	import { sidebar } from '#lib/remote/mail.remote.js';
	import { Alert, Badge, Button, Card, Dialog, FormActions } from '#lib/components/ui/index.js';
	import MenuButton from '#lib/components/MenuButton.svelte';
	import AddAccount from './AddAccount.svelte';
	import AppearanceCard from './AppearanceCard.svelte';
	import Identities from './Identities.svelte';
	import PasskeysCard from './PasskeysCard.svelte';
	import TwoFactorCard from './TwoFactorCard.svelte';

	const accounts = $derived(await listAccounts());
	// sync status changes all the time: take it from the live sidebar stream
	const live = $derived(new Map((await sidebar()).map((a) => [a.id, a.status])));
	const statusOf = (account: (typeof accounts)[number]) => live.get(account.id) ?? account.status;

	let adding = $state(false);
	let addressesOf = $state<string | null>(null);
	const addressesAccount = $derived(accounts.find((a) => a.id === addressesOf));
	let removing = $state<{ id: string; email: string } | null>(null);
	let removeError = $state('');

	const tones = {
		idle: 'success',
		syncing: 'primary',
		connecting: 'primary',
		error: 'danger',
		stopped: 'neutral'
	} as const;

	async function confirmRemove() {
		if (!removing) return;
		removeError = '';
		try {
			await removeAccount(removing.id);
			removing = null;
		} catch (e) {
			removeError = e instanceof Error ? e.message : 'Could not remove the account';
		}
	}
</script>

<svelte:head><title>Settings · Postis</title></svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto grid max-w-2xl gap-6 px-4 py-6 sm:px-6 sm:py-8">
		<h1 class="flex items-center gap-2 text-xl font-semibold"><MenuButton /> Settings</h1>

		<Card title="Mail accounts" description="IMAP accounts shown in the sidebar." flush>
			{#snippet actions()}
				<Button size="sm" onclick={() => (adding = true)}><PlusIcon /> Add account</Button>
			{/snippet}
			<ul class="divide-y divide-line">
				{#each accounts as account (account.id)}
					{@const status = statusOf(account)}
					<li class="flex items-center gap-4 px-5 py-3">
						<div class="min-w-0 flex-1">
							<p class="truncate text-sm font-medium">{account.email}</p>
							<p class="truncate text-xs text-muted">
								IMAP {account.imapHost}:{account.imapPort} · SMTP {account.smtpHost}:{account.smtpPort}
								{#if account.username !== account.email}· user {account.username}{/if}
							</p>
							{#if account.identities.length}
								<p class="truncate text-xs text-muted">
									Also sends as {account.identities.map((i) => i.email).join(', ')}
								</p>
							{/if}
							{#if status.state === 'error'}
								<p class="mt-1 text-xs text-danger">{status.error}</p>
							{/if}
						</div>
						<Badge tone={tones[status.state]}>{status.state}</Badge>
						<Button
							variant="ghost"
							size="icon"
							aria-label="Sender addresses for {account.email}"
							title="Sender addresses"
							onclick={() => (addressesOf = account.id)}
						>
							<AtSignIcon />
						</Button>
						<Button
							variant="ghost"
							size="icon"
							href={resolve('/(app)/settings/[account]', { account: account.id })}
							aria-label="Filters and vacation reply for {account.email}"
							title="Filters and vacation reply"
						>
							<FunnelIcon />
						</Button>
						<Button
							variant="ghost"
							size="icon"
							aria-label="Remove {account.email}"
							title="Remove"
							onclick={() => (removing = account)}
						>
							<Trash2Icon />
						</Button>
					</li>
				{:else}
					<li class="px-5 py-6 text-center text-sm text-muted">No accounts yet.</li>
				{/each}
			</ul>
		</Card>

		<AppearanceCard />

		<PasskeysCard />

		<TwoFactorCard />
	</div>
</div>

<Dialog bind:open={adding} title="Add mail account">
	<AddAccount ondone={() => (adding = false)} />
</Dialog>

<Dialog
	bind:open={() => !!addressesAccount, (open) => !open && (addressesOf = null)}
	title="Sender addresses"
	description="Addresses you can pick under “From” when writing with {addressesAccount?.email}."
>
	{#if addressesAccount}
		{#key addressesAccount.id}
			<Identities account={addressesAccount} />
		{/key}
	{/if}
</Dialog>

<Dialog
	bind:open={() => !!removing, (open) => !open && (removing = null)}
	title="Remove account"
	description={removing?.email}
>
	<div class="grid gap-4">
		<p class="text-sm text-muted">
			Postis forgets this account and its cached mail. The mail on the server is not touched.
		</p>
		{#if removeError}<Alert tone="error">{removeError}</Alert>{/if}
		<FormActions>
			<Button variant="secondary" onclick={() => (removing = null)}>Cancel</Button>
			<Button variant="danger" onclick={confirmRemove}>Remove</Button>
		</FormActions>
	</div>
</Dialog>
