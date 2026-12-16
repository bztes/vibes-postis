<script lang="ts">
	import type { Channel } from '@bztes/vibes-pwdless/client';
	import FingerprintIcon from '@lucide/svelte/icons/fingerprint';
	import MailCheckIcon from '@lucide/svelte/icons/mail-check';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import UserPlusIcon from '@lucide/svelte/icons/user-plus';
	import {
		addUser,
		deleteUser,
		getSignupOpen,
		listUsers,
		resetPasskeys,
		setEmail,
		setRole,
		setSignupOpen
	} from '#lib/remote/users.remote.js';
	import {
		Alert,
		Badge,
		Button,
		Card,
		Checkbox,
		ConfirmDelete,
		Dialog,
		Field,
		FormActions,
		Input,
		Select
	} from '#lib/components/ui/index.js';

	let { meId }: { meId: string } = $props();

	const ROLES = [
		{ value: 'user', label: 'user' },
		{ value: 'admin', label: 'admin' }
	] as const;

	const users = $derived(await listUsers());
	const signupOpen = $derived(await getSignupOpen());

	let adding = $state(false);
	/** `channel` null: too many links for this address just now, none was sent */
	let added = $state<{ email: string; channel: Channel | null } | null>(null);
	let actionError = $state('');

	/** the user whose email is being changed */
	let editing = $state<{ id: string; email: string } | null>(null);

	const f = addUser.fields;

	async function run(action: () => Promise<unknown>) {
		actionError = '';
		try {
			await action();
		} catch (e) {
			actionError = e instanceof Error ? e.message : 'That did not work';
		}
	}

	function closeAdd() {
		adding = false;
		added = null;
	}

	function editEmail(u: { id: string; email: string }) {
		editing = u;
		setEmail.fields.set({ id: u.id, email: u.email });
	}
</script>

<Card title="Users" description="People who can sign in to this Postis." flush>
	{#snippet actions()}
		<Button size="sm" onclick={() => (adding = true)}><UserPlusIcon /> Add user</Button>
	{/snippet}
	<div class="border-b border-line px-5 py-4">
		<Checkbox
			label="Open sign-up"
			description="Anyone who can reach this site may create a login. They get a sign-in link by email."
			checked={signupOpen}
			onchange={(e: Event & { currentTarget: HTMLInputElement }) =>
				run(() => setSignupOpen(e.currentTarget.checked))}
		/>
	</div>
	{#if actionError}
		<div class="border-b border-line px-5 py-3"><Alert tone="error">{actionError}</Alert></div>
	{/if}
	<ul class="divide-y divide-line">
		{#each users as u (u.id)}
			<li class="flex items-center gap-3 px-5 py-3">
				<div class="min-w-0 flex-1">
					<p class="truncate text-sm font-medium">{u.name || u.email}</p>
					{#if u.name}<p class="truncate text-xs text-muted">{u.email}</p>{/if}
				</div>
				{#if u.passkeys}
					<Badge tone="success">{u.passkeys} {u.passkeys === 1 ? 'passkey' : 'passkeys'}</Badge>
				{/if}
				{#if u.id === meId}
					<Badge tone="primary">you · {u.role}</Badge>
				{:else}
					<Select
						size="sm"
						class="w-auto"
						options={ROLES}
						aria-label="Role of {u.email}"
						value={u.role}
						onchange={(e: Event & { currentTarget: HTMLSelectElement }) =>
							run(() => setRole({ id: u.id, role: e.currentTarget.value as 'admin' | 'user' }))}
					/>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Change the email of {u.email}"
						title="Change email"
						onclick={() => editEmail(u)}
					>
						<PencilIcon />
					</Button>
					{#if u.passkeys}
						<ConfirmDelete
							form={resetPasskeys.for(u.id)}
							id={u.id}
							icon={FingerprintIcon}
							title="Remove the passkeys of {u.email}"
							message="For lost devices: their passkeys stop working and they are signed out. They sign in with an email link again."
							confirmLabel="Remove passkeys"
						/>
					{/if}
					<ConfirmDelete
						form={deleteUser.for(u.id)}
						id={u.id}
						title="Delete {u.email}"
						message="Deletes this login with its mail accounts and cached mail. The mail on the servers is not touched."
					/>
				{/if}
			</li>
		{/each}
	</ul>
</Card>

<Dialog
	bind:open={() => adding, (open) => !open && closeAdd()}
	title="Add a user"
	description="They get a sign-in link by email and add a passkey afterwards."
>
	{#if added}
		<div class="grid gap-4">
			<p class="flex items-start gap-2 text-sm text-muted">
				<MailCheckIcon class="mt-0.5 size-4 shrink-0 text-success" />
				<span>
					{#if added.channel === 'email'}
						A sign-in link went to <strong>{added.email}</strong>. When it expires, they ask for a
						new one on the sign-in page.
					{:else if added.channel === 'log'}
						Postis can’t send email yet (no mail server below), so the sign-in link for
						<strong>{added.email}</strong> is in the server log.
					{:else}
						<strong>{added.email}</strong> can now ask for a sign-in link on the sign-in page.
					{/if}
				</span>
			</p>
			<FormActions>
				<Button variant="secondary" onclick={closeAdd}>Done</Button>
			</FormActions>
		</div>
	{:else}
		<form
			{...addUser.enhance(async ({ submit }) => {
				if (await submit()) added = addUser.result ?? null;
			})}
			class="grid gap-4"
		>
			{#each f.allIssues()?.filter((i) => !i.path.length) ?? [] as issue (issue.message)}
				<Alert tone="error">{issue.message}</Alert>
			{/each}
			<Field label="Email address" hint="Sign-in links go here." issues={f.email.issues()}>
				<Input {...f.email.as('email')} autocomplete="off" required />
			</Field>
			<Field label="Name" issues={f.name.issues()}>
				<Input {...f.name.as('text')} autocomplete="off" />
			</Field>
			<Field label="Role" issues={f.role.issues()}>
				<Select {...f.role.as('select')} options={ROLES} />
			</Field>
			<FormActions>
				<Button type="button" variant="secondary" onclick={closeAdd}>Cancel</Button>
				<Button type="submit" disabled={!!addUser.pending}>Add user</Button>
			</FormActions>
		</form>
	{/if}
</Dialog>

<Dialog
	bind:open={() => !!editing, (open) => !open && (editing = null)}
	title="Change email"
	description="Their sign-in links go to the new address. They are signed out everywhere and the old address is told."
>
	{@const ef = setEmail.fields}
	<form
		{...setEmail.enhance(async ({ submit }) => {
			if (await submit()) editing = null;
		})}
		class="grid gap-4"
	>
		<input {...ef.id.as('hidden', editing?.id ?? '')} />
		<Field label="Email address" issues={ef.email.issues()}>
			<Input {...ef.email.as('email')} autocomplete="off" required />
		</Field>
		{#each ef.allIssues()?.filter((i) => !i.path.length) ?? [] as issue (issue.message)}
			<Alert tone="error">{issue.message}</Alert>
		{/each}
		<FormActions>
			<Button type="button" variant="secondary" onclick={() => (editing = null)}>Cancel</Button>
			<Button type="submit" disabled={!!setEmail.pending}>Save</Button>
		</FormActions>
	</form>
</Dialog>
