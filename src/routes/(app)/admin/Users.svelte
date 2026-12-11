<script lang="ts">
	import MailIcon from '@lucide/svelte/icons/mail';
	import ShieldOffIcon from '@lucide/svelte/icons/shield-off';
	import UserPlusIcon from '@lucide/svelte/icons/user-plus';
	import XIcon from '@lucide/svelte/icons/x';
	import {
		createInvite,
		deleteUser,
		getSignupOpen,
		listInvites,
		listUsers,
		resetUserMfa,
		revokeInvite,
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
		CopyButton,
		Dialog,
		Field,
		FormActions,
		Input,
		button
	} from '#lib/components/ui/index.js';

	let { meId }: { meId: string } = $props();

	const users = $derived(await listUsers());
	const invites = $derived(await listInvites());
	const signupOpen = $derived(await getSignupOpen());

	let inviting = $state(false);
	let created = $state<{ email: string; link: string } | null>(null);
	let actionError = $state('');

	const f = createInvite.fields;

	const mailto = (inv: { email: string; link: string }) =>
		`mailto:${inv.email}?` +
		new URLSearchParams({
			subject: 'Your invite to Postis',
			body: `You are invited to Postis. Create your login here:\n\n${inv.link}\n\nThe link works once and expires in 7 days.`
		})
			.toString()
			.replaceAll('+', '%20');

	async function run(action: () => Promise<unknown>) {
		actionError = '';
		try {
			await action();
		} catch (e) {
			actionError = e instanceof Error ? e.message : 'That did not work';
		}
	}

	function closeInvite() {
		inviting = false;
		created = null;
	}
</script>

<Card title="Users" description="People who can sign in to this Postis." flush>
	{#snippet actions()}
		<Button size="sm" onclick={() => (inviting = true)}><UserPlusIcon /> Invite</Button>
	{/snippet}
	<div class="border-b border-zinc-100 px-5 py-4">
		<Checkbox
			label="Open sign-up"
			description="Anyone who can reach this site may create a login. Invites work either way."
			checked={signupOpen}
			onchange={(e: Event & { currentTarget: HTMLInputElement }) =>
				run(() => setSignupOpen(e.currentTarget.checked))}
		/>
	</div>
	{#if actionError}
		<div class="border-b border-zinc-100 px-5 py-3"><Alert tone="error">{actionError}</Alert></div>
	{/if}
	<ul class="divide-y divide-zinc-100">
		{#each users as u (u.id)}
			<li class="flex items-center gap-3 px-5 py-3">
				<div class="min-w-0 flex-1">
					<p class="truncate text-sm font-medium">{u.name || u.email}</p>
					{#if u.name}<p class="truncate text-xs text-zinc-500">{u.email}</p>{/if}
				</div>
				{#if u.mfa}<Badge tone="ok">2FA</Badge>{/if}
				{#if u.id === meId}
					<Badge tone="info">you · {u.role}</Badge>
				{:else}
					<select
						class="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-sm"
						aria-label="Role of {u.email}"
						value={u.role}
						onchange={(e) =>
							run(() => setRole({ id: u.id, role: e.currentTarget.value as 'admin' | 'user' }))}
					>
						<option value="user">user</option>
						<option value="admin">admin</option>
					</select>
					{#if u.mfa}
						<ConfirmDelete
							form={resetUserMfa.for(u.id)}
							id={u.id}
							icon={ShieldOffIcon}
							title="Turn off two-factor auth for {u.email}"
							message="Their authenticator app and recovery codes stop working and they are signed out."
							confirmLabel="Turn off"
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
		{#each invites as inv (inv.id)}
			<li class="flex items-center gap-3 px-5 py-3">
				<div class="min-w-0 flex-1">
					<p class="truncate text-sm font-medium text-zinc-500">{inv.email}</p>
					<p class="truncate text-xs text-zinc-400">
						{inv.expired
							? 'Invite expired'
							: `Invited · expires ${inv.expiresAt.toLocaleDateString()}`}
					</p>
				</div>
				<Badge tone={inv.expired ? 'neutral' : 'warn'}>{inv.role}</Badge>
				<Button
					variant="ghost"
					size="icon"
					aria-label="Revoke invite for {inv.email}"
					title="Revoke invite"
					onclick={() => run(() => revokeInvite(inv.id))}
				>
					<XIcon />
				</Button>
			</li>
		{/each}
	</ul>
</Card>

<Dialog
	bind:open={() => inviting, (open) => !open && closeInvite()}
	title="Invite someone"
	description="They get a link to create their login, even while sign-up is closed."
>
	{#if created}
		<div class="grid gap-4">
			<p class="text-sm text-zinc-600">
				Send this link to <strong>{created.email}</strong>. It works once and expires in 7 days.
				Postis shows it only now.
			</p>
			<div class="flex items-center gap-1 rounded-lg bg-zinc-50 py-1 pr-1 pl-3">
				<code class="min-w-0 flex-1 truncate text-xs">{created.link}</code>
				<CopyButton value={created.link} label="Copy link" />
			</div>
			<FormActions>
				<Button variant="secondary" onclick={closeInvite}>Done</Button>
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- mailto: link -->
				<a href={mailto(created)} class={button()}><MailIcon /> Send by email</a>
			</FormActions>
		</div>
	{:else}
		<form
			{...createInvite.enhance(async (form) => {
				if (await form.submit()) created = createInvite.result ?? null;
			})}
			class="grid gap-4"
		>
			{#each f.allIssues()?.filter((i) => !i.path.length) ?? [] as issue (issue.message)}
				<Alert tone="error">{issue.message}</Alert>
			{/each}
			<Field label="Email address" issues={f.email.issues()}>
				<Input {...f.email.as('email')} autocomplete="off" required />
			</Field>
			<Field label="Role" issues={f.role.issues()}>
				<select
					{...f.role.as('select')}
					class="h-9 rounded-lg border border-zinc-300 bg-white px-3 text-sm"
				>
					<option value="user">user</option>
					<option value="admin">admin</option>
				</select>
			</Field>
			<FormActions>
				<Button type="button" variant="secondary" onclick={closeInvite}>Cancel</Button>
				<Button type="submit" disabled={!!createInvite.pending}>Create invite link</Button>
			</FormActions>
		</form>
	{/if}
</Dialog>
