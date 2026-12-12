<script lang="ts">
	import { untrack } from 'svelte';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import XIcon from '@lucide/svelte/icons/x';
	import { FIELD_LABELS, OP_LABELS, type Filter } from '#lib/filters.js';
	import {
		Button,
		Checkbox,
		Field,
		FormActions,
		Input,
		Select,
		input
	} from '#lib/components/ui/index.js';

	let {
		filter,
		folders,
		canFlag,
		canMove,
		oncancel,
		ondone
	}: {
		filter: Filter;
		folders: { path: string; name: string; specialUse: string | null }[];
		canFlag: boolean;
		canMove: boolean;
		oncancel: () => void;
		ondone: (f: Filter) => void;
	} = $props();

	let f = $state(untrack(() => $state.snapshot(filter)));
	let issue = $state('');

	const options = <K extends string>(labels: Record<K, string>) =>
		(Object.entries(labels) as [K, string][]).map(([value, label]) => ({ value, label }));

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!f.conditions.some((c) => c.value.trim())) {
			issue = 'Add at least one condition with a value';
			return;
		}
		const a = f.actions;
		if (!a.delete && !a.moveTo && !a.markRead && !a.star && !a.forwardTo.trim()) {
			issue = 'Choose at least one action';
			return;
		}
		if (a.forwardTo.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.forwardTo.trim())) {
			issue = 'Enter a valid address to forward to';
			return;
		}
		ondone({
			...$state.snapshot(f),
			actions: { ...$state.snapshot(f.actions), forwardTo: a.forwardTo.trim() }
		});
	}
</script>

<form class="grid gap-4" onsubmit={submit}>
	<Field label="Name">
		<Input bind:value={f.name} placeholder="Newsletters" />
	</Field>

	<fieldset class="grid gap-2">
		<legend class="mb-1.5 text-sm font-medium text-fg">
			When
			<select bind:value={f.match} class="mx-1 rounded border-line text-sm" aria-label="Match">
				<option value="all">all</option>
				<option value="any">any</option>
			</select>
			of these match
		</legend>
		{#each f.conditions as c, i (i)}
			<div class="flex flex-wrap items-center gap-2">
				<Select
					bind:value={c.field}
					options={options(FIELD_LABELS)}
					class="w-auto"
					aria-label="Field"
				/>
				<Select
					bind:value={c.op}
					options={options(OP_LABELS)}
					class="w-auto"
					aria-label="Comparison"
				/>
				<Input bind:value={c.value} class="min-w-32 flex-1" aria-label="Value" />
				<Button
					type="button"
					variant="ghost"
					size="icon"
					aria-label="Remove condition"
					disabled={f.conditions.length === 1}
					onclick={() => (f.conditions = f.conditions.filter((_, j) => j !== i))}
				>
					<XIcon />
				</Button>
			</div>
		{/each}
		<Button
			type="button"
			variant="ghost"
			size="sm"
			class="justify-self-start"
			onclick={() =>
				(f.conditions = [...f.conditions, { field: 'subject', op: 'contains', value: '' }])}
		>
			<PlusIcon /> Condition
		</Button>
	</fieldset>

	<fieldset class="grid gap-3">
		<legend class="mb-1.5 text-sm font-medium text-fg">Then</legend>
		{#if canMove}
			<label class="flex items-center gap-2 text-sm">
				<span class="w-20 shrink-0 text-muted">Move to</span>
				<select
					bind:value={f.actions.moveTo}
					class={input({ class: 'flex-1 pr-8' })}
					disabled={f.actions.delete}
				>
					<option value="">— keep in Inbox —</option>
					{#each folders.filter((x) => x.specialUse !== '\\Inbox') as folder (folder.path)}
						<option value={folder.path}>{folder.path}</option>
					{/each}
				</select>
			</label>
		{/if}
		<label class="flex items-center gap-2 text-sm">
			<span class="w-20 shrink-0 text-muted">Forward to</span>
			<Input bind:value={f.actions.forwardTo} type="email" placeholder="optional" class="flex-1" />
		</label>
		{#if canFlag}
			<Checkbox label="Mark as read" bind:checked={f.actions.markRead} />
			<Checkbox label="Star it" bind:checked={f.actions.star} />
		{/if}
		<Checkbox
			label="Delete it"
			description="Gone for good, not moved to Trash"
			bind:checked={f.actions.delete}
		/>
		<Checkbox
			label="Stop here"
			description="Don't apply the filters below to this message"
			bind:checked={f.stop}
		/>
	</fieldset>

	{#if issue}<p class="text-sm text-danger">{issue}</p>{/if}
	<FormActions>
		<Button type="button" variant="secondary" onclick={oncancel}>Cancel</Button>
		<Button type="submit">Done</Button>
	</FormActions>
</form>
