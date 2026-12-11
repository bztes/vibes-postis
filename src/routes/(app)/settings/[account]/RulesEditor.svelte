<script lang="ts">
	import { untrack } from 'svelte';
	import ArrowDownIcon from '@lucide/svelte/icons/arrow-down';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import { saveFilters } from '#lib/remote/filters.remote.js';
	import {
		FIELD_LABELS,
		newFilter,
		OP_LABELS,
		type Filter,
		type FilterRules
	} from '#lib/filters.js';
	import {
		Alert,
		Button,
		Card,
		Checkbox,
		Dialog,
		Field,
		Input,
		Textarea
	} from '#lib/components/ui/index.js';
	import FilterForm from './FilterForm.svelte';

	type Data = {
		account: { id: string; email: string };
		rules: FilterRules;
		otherActive: string | null;
		extensions: string[];
		folders: { path: string; name: string; specialUse: string | null }[];
	};

	let { data }: { data: Data } = $props();

	const initial = untrack(() => data);
	let rules = $state<FilterRules>(structuredClone(initial.rules));
	let saved = $state(JSON.stringify(initial.rules));
	const dirty = $derived(JSON.stringify(rules) !== saved);
	const has = (ext: string) => initial.extensions.includes(ext);
	const canDate = has('date') && has('relational');

	let editing = $state<{ filter: Filter; index: number | null } | null>(null);
	let busy = $state(false);
	let error = $state('');
	let done = $state(false);

	const folderName = (path: string) => initial.folders.find((f) => f.path === path)?.name ?? path;

	function summary(f: Filter) {
		const conds = f.conditions
			.filter((c) => c.value.trim())
			.map((c) => `${FIELD_LABELS[c.field]} ${OP_LABELS[c.op]} “${c.value}”`)
			.join(f.match === 'any' ? ' or ' : ' and ');
		const a = f.actions;
		const acts = [
			a.delete ? 'delete' : a.moveTo && `move to ${folderName(a.moveTo)}`,
			a.markRead && 'mark as read',
			a.star && 'star',
			a.forwardTo && `forward to ${a.forwardTo}`
		].filter(Boolean);
		return `${conds || 'no conditions'} → ${acts.join(', ') || 'nothing'}`;
	}

	function move(i: number, d: number) {
		const list = [...rules.filters];
		[list[i], list[i + d]] = [list[i + d], list[i]];
		rules.filters = list;
	}

	async function save() {
		busy = true;
		error = '';
		done = false;
		try {
			const snapshot = $state.snapshot(rules);
			await saveFilters({ accountId: initial.account.id, rules: snapshot });
			saved = JSON.stringify(snapshot);
			done = true;
		} catch (e) {
			error =
				(e as { body?: { message?: string } }).body?.message ??
				(e instanceof Error ? e.message : 'Could not save');
		} finally {
			busy = false;
		}
	}
</script>

{#if initial.otherActive}
	<Alert tone="info">
		Your server runs another filter script, “{initial.otherActive}”. Saving here turns it off and
		uses Postis's rules instead.
	</Alert>
{/if}

<Card
	title="Vacation reply"
	description="Answers incoming mail automatically, once per sender within the chosen number of days."
>
	{#if !has('vacation')}
		<p class="text-sm text-zinc-500">Your mail server does not support vacation replies.</p>
	{:else}
		<div class="grid gap-4">
			<Checkbox label="Send a vacation reply" bind:checked={rules.vacation.enabled} />
			{#if rules.vacation.enabled}
				{#if canDate}
					<div class="grid grid-cols-2 gap-3">
						<Field label="From" hint="Empty: starting now">
							<Input type="date" bind:value={rules.vacation.start} />
						</Field>
						<Field label="Until" hint="Empty: until turned off">
							<Input type="date" bind:value={rules.vacation.end} />
						</Field>
					</div>
				{/if}
				<Field label="Subject" hint="Empty: “Auto: ” and the original subject">
					<Input bind:value={rules.vacation.subject} placeholder="Out of office" />
				</Field>
				<Field label="Message">
					<Textarea
						bind:value={rules.vacation.body}
						rows={6}
						class="font-sans"
						placeholder="I'm away until … and will answer when I'm back."
					/>
				</Field>
				<Field label="Reply to the same sender at most every" hint="days (1–30)">
					<Input type="number" min={1} max={30} bind:value={rules.vacation.days} class="w-24" />
				</Field>
			{/if}
		</div>
	{/if}
</Card>

<Card
	title="Filters"
	description="Applied to new mail in this order. Mail no filter moves stays in the Inbox."
	flush
>
	{#snippet actions()}
		<Button size="sm" onclick={() => (editing = { filter: newFilter(), index: null })}>
			<PlusIcon /> Add filter
		</Button>
	{/snippet}
	<ul class="divide-y divide-zinc-100">
		{#each rules.filters as f, i (f.id)}
			<li class={['flex items-center gap-3 px-5 py-3', !f.enabled && 'opacity-60']}>
				<input
					type="checkbox"
					bind:checked={f.enabled}
					class="size-4 accent-zinc-900"
					aria-label="Use {f.name || 'this filter'}"
				/>
				<div class="min-w-0 flex-1">
					<p class="truncate text-sm font-medium">{f.name || 'Unnamed filter'}</p>
					<p class="truncate text-xs text-zinc-500" title={summary(f)}>{summary(f)}</p>
				</div>
				<div class="flex shrink-0 items-center">
					<Button
						variant="ghost"
						size="icon"
						disabled={i === 0}
						aria-label="Move up"
						onclick={() => move(i, -1)}
					>
						<ArrowUpIcon />
					</Button>
					<Button
						variant="ghost"
						size="icon"
						disabled={i === rules.filters.length - 1}
						aria-label="Move down"
						onclick={() => move(i, 1)}
					>
						<ArrowDownIcon />
					</Button>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Edit"
						onclick={() => (editing = { filter: structuredClone($state.snapshot(f)), index: i })}
					>
						<PencilIcon />
					</Button>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Delete"
						onclick={() => (rules.filters = rules.filters.filter((x) => x.id !== f.id))}
					>
						<Trash2Icon />
					</Button>
				</div>
			</li>
		{:else}
			<li class="px-5 py-6 text-center text-sm text-zinc-500">No filters yet.</li>
		{/each}
	</ul>
</Card>

<div
	class="sticky bottom-0 -mx-4 flex items-center justify-end gap-3 border-t border-zinc-200 bg-zinc-50/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border"
>
	{#if error}<span class="flex-1 text-sm text-rose-600">{error}</span>
	{:else if done && !dirty}<span class="flex-1 text-sm text-emerald-700">Saved on the server</span>
	{:else if dirty}<span class="flex-1 text-sm text-zinc-500">Unsaved changes</span>{/if}
	<Button onclick={save} disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save'}</Button>
</div>

<Dialog
	bind:open={() => !!editing, (open) => !open && (editing = null)}
	title={editing?.index === null ? 'New filter' : 'Edit filter'}
>
	{#if editing}
		<FilterForm
			filter={editing.filter}
			folders={initial.folders}
			canFlag={has('imap4flags')}
			canMove={has('fileinto')}
			oncancel={() => (editing = null)}
			ondone={(f: Filter) => {
				if (!editing) return;
				if (editing.index === null) rules.filters = [...rules.filters, f];
				else rules.filters[editing.index] = f;
				editing = null;
			}}
		/>
	{/if}
</Dialog>
