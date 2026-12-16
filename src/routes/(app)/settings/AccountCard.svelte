<!-- Your name and the email you sign in with. A new email needs "confirm it's you" first. -->
<script lang="ts">
	import { getMe, updateAccount } from '#lib/remote/auth.remote.js';
	import { Alert, Button, Card, Dialog, Field, Input } from '#lib/components/ui/index.js';
	import ConfirmIdentity from './ConfirmIdentity.svelte';

	const me = $derived(await getMe());
	const f = updateAccount.fields;

	let form = $state<HTMLFormElement>();
	let confirming = $state(false);
</script>

<Card title="Account" description="You sign in with your email; sign-in links go there.">
	<form
		bind:this={form}
		{...updateAccount.enhance(async ({ submit }) => {
			if ((await submit()) && updateAccount.result?.confirm) confirming = true;
		})}
		class="grid max-w-sm gap-4"
	>
		{#each f.allIssues()?.filter((i) => !i.path.length) ?? [] as issue (issue.message)}
			<Alert tone="error">{issue.message}</Alert>
		{/each}
		{#if updateAccount.result?.saved}
			<Alert tone="success">
				Saved.{#if updateAccount.result.emailChanged}
					You were signed out on your other devices.{/if}
			</Alert>
		{/if}
		<Field label="Name" issues={f.name.issues()}>
			<Input {...f.name.as('text', me.name)} autocomplete="name" />
		</Field>
		<Field label="Email" issues={f.email.issues()}>
			<Input {...f.email.as('email', me.email)} autocomplete="email" required />
		</Field>
		<div>
			<Button type="submit" disabled={!!updateAccount.pending}>Save</Button>
		</div>
	</form>
</Card>

<Dialog bind:open={confirming} title="Confirm it’s you">
	<ConfirmIdentity
		onconfirmed={() => {
			confirming = false;
			form?.requestSubmit();
		}}
		oncancel={() => (confirming = false)}
	/>
</Dialog>
