<script lang="ts">
	import { untrack } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import PaperclipIcon from '@lucide/svelte/icons/paperclip';
	import SendIcon from '@lucide/svelte/icons/send';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import XIcon from '@lucide/svelte/icons/x';
	import {
		discardCommand,
		saveDraftCommand,
		sendCommand,
		type ComposeStart
	} from '#lib/remote/compose.remote.js';
	import { fileSize } from '#lib/format.js';
	import { Alert, Button } from '#lib/components/ui/index.js';
	import MenuButton from '#lib/components/MenuButton.svelte';
	import RecipientInput from './RecipientInput.svelte';

	type Mode = 'new' | 'reply' | 'replyAll' | 'forward' | 'draft';
	type Upload = { id: string; name: string; type: string; size: number };
	type Pending = { key: number; name: string; error?: string };

	let { start, mode }: { start: ComposeStart; mode: Mode } = $props();

	// the editor owns its copy; `start` is only where it begins (the page is keyed)
	const init = untrack(() => start);
	let accountId = $state(init.accountId);
	let identityId = $state(init.identityId);
	let to = $state(init.to);
	let cc = $state(init.cc);
	let bcc = $state(init.bcc);
	let subject = $state(init.subject);
	let body = $state(init.body);
	let attachments = $state<Upload[]>(init.attachments);
	let showCc = $state(init.cc.length > 0 || init.bcc.length > 0);
	let uploading = $state<Pending[]>([]);

	const keyOf = (s: { accountId: string; identityId: string | null }) =>
		`${s.accountId}/${s.identityId ?? ''}`;
	const sender = $derived(
		init.senders.find((s) => keyOf(s) === keyOf({ accountId, identityId })) ?? init.senders[0]
	);
	const domain = init.senders.find((s) => s.accountId === init.accountId)!.email.split('@')[1];
	const messageId = init.messageId ?? `<${crypto.randomUUID()}@${domain}>`;
	/** where a draft of this message is saved right now */
	let savedIn = $state<string | null>(untrack(() => mode) === 'draft' ? init.accountId : null);

	const outgoing = () => ({
		accountId,
		identityId,
		savedIn,
		messageId,
		to,
		cc,
		bcc,
		subject,
		body,
		inReplyTo: init.inReplyTo,
		references: init.references,
		forwardOf: init.forwardOf,
		attachments: attachments.map((a) => a.id)
	});
	const content = () =>
		JSON.stringify({
			accountId,
			identityId,
			to,
			cc,
			bcc,
			subject,
			body,
			a: attachments.map((a) => a.id)
		});

	let saved = $state(untrack(content));
	const dirty = $derived(content() !== saved);
	let status = $state<'idle' | 'saving' | 'saved' | 'sending' | 'done'>('idle');
	let error = $state('');

	const message = (e: unknown) =>
		(e as { body?: { message?: string } }).body?.message ??
		(e instanceof Error ? e.message : 'Something went wrong');

	// one save at a time; a change during a save is saved right after
	let saving: Promise<void> | null = null;
	function save(): Promise<void> {
		if (status === 'sending' || status === 'done') return Promise.resolve();
		if (saving) return saving.then(() => (dirty ? save() : undefined));
		const snapshot = content();
		if (snapshot === saved) return Promise.resolve();
		status = 'saving';
		saving = (async () => {
			try {
				const res = await saveDraftCommand(outgoing());
				savedIn = res.savedIn;
				saved = snapshot;
				status = 'saved';
				error = '';
			} catch (e) {
				status = 'idle';
				error = `Draft not saved: ${message(e)}`;
			} finally {
				saving = null;
			}
		})();
		return saving;
	}

	// autosave a few seconds after typing stops
	$effect(() => {
		if (!dirty || uploading.length) return;
		const timer = setTimeout(() => void save(), 3000);
		return () => clearTimeout(timer);
	});

	beforeNavigate(({ willUnload, cancel }) => {
		if (status === 'done' || !dirty) return;
		if (willUnload) {
			// a tab close cannot wait for the save
			cancel();
			return;
		}
		void save();
	});

	const invalid = $derived(
		[...to, ...cc, ...bcc].filter(
			(a) => !/^[^@\s<>,;"]+@[^@\s<>,;"]+\.[^@\s<>,;"]+$/.test(a.address)
		)
	);

	function leave() {
		if (history.length > 1) history.back();
		else void goto(resolve('/(app)'));
	}

	let fields = $state<{ commit: () => void }[]>([]);

	async function send() {
		error = '';
		// an address still being typed counts
		for (const f of fields) f?.commit();
		if (!to.length && !cc.length && !bcc.length) {
			error = 'Add at least one recipient';
			return;
		}
		if (invalid.length) {
			error = `Check these addresses: ${invalid.map((a) => a.address).join(', ')}`;
			return;
		}
		if (uploading.length) {
			error = 'Wait for the attachments to finish uploading';
			return;
		}
		if (!subject.trim() && !confirm('Send without a subject?')) return;
		// a draft save that is still running must not land after the send
		await saving;
		status = 'sending';
		try {
			await sendCommand(outgoing());
			status = 'done';
			leave();
		} catch (e) {
			status = 'idle';
			error = message(e);
		}
	}

	async function discard() {
		if (dirty && (body.trim() || subject.trim()) && !confirm('Discard this message?')) return;
		await saving;
		status = 'done';
		try {
			await discardCommand({
				accountId: savedIn,
				messageId,
				attachments: attachments.map((a) => a.id)
			});
		} catch {
			// the draft stays in Drafts; nothing else to do
		}
		leave();
	}

	let uploadKey = 0;
	async function upload(files: FileList | File[]) {
		for (const file of files) {
			const pending: Pending = { key: ++uploadKey, name: file.name };
			uploading = [...uploading, pending];
			const drop = () => (uploading = uploading.filter((p) => p.key !== pending.key));
			if (file.size > 25 * 1024 * 1024) {
				drop();
				error = `${file.name} is larger than 25 MB`;
				continue;
			}
			try {
				const data = new FormData();
				data.append('file', file);
				const res = await fetch(resolve('/uploads'), { method: 'POST', body: data });
				if (!res.ok) {
					const body = (await res.json().catch(() => null)) as { message?: string } | null;
					throw new Error(body?.message ?? `Upload failed (${res.status})`);
				}
				attachments = [...attachments, (await res.json()) as Upload];
			} catch (e) {
				error = `${file.name}: ${message(e)}`;
			} finally {
				drop();
			}
		}
	}

	let dragging = $state(false);

	function onkeydown(e: KeyboardEvent) {
		if (!(e.metaKey || e.ctrlKey)) return;
		if (e.key === 'Enter') {
			e.preventDefault();
			void send();
		} else if (e.key === 's') {
			e.preventDefault();
			void save();
		}
	}

	const titles: Record<Mode, string> = {
		new: 'New message',
		reply: 'Reply',
		replyAll: 'Reply all',
		forward: 'Forward',
		draft: 'Draft'
	};
</script>

<svelte:window {onkeydown} />

<form
	class="relative flex h-full flex-col"
	onsubmit={(e) => {
		e.preventDefault();
		void send();
	}}
	ondragover={(e) => {
		if (e.dataTransfer?.types.includes('Files')) {
			e.preventDefault();
			dragging = true;
		}
	}}
	ondragleave={(e) => {
		if (e.currentTarget === e.target) dragging = false;
	}}
	ondrop={(e) => {
		e.preventDefault();
		dragging = false;
		if (e.dataTransfer?.files.length) void upload(e.dataTransfer.files);
	}}
>
	<header class="flex h-14 shrink-0 items-center gap-2 border-b border-zinc-100 px-4 sm:px-6">
		<MenuButton />
		<h1 class="truncate font-semibold">{titles[mode]}</h1>
		<span class="text-xs text-zinc-500" aria-live="polite">
			{#if status === 'saving'}Saving…{:else if status === 'saved' && !dirty}Draft saved{/if}
		</span>
		<div class="ml-auto flex items-center gap-1">
			<Button
				type="button"
				variant="ghost"
				size="icon"
				onclick={discard}
				aria-label="Discard"
				title="Discard"
				disabled={status === 'sending'}
			>
				<Trash2Icon />
			</Button>
			<Button
				type="submit"
				disabled={status === 'sending' || status === 'done'}
				title="Send (Ctrl+Enter)"
			>
				{#if status === 'sending'}
					<LoaderCircleIcon class="animate-spin" /> Sending…
				{:else}
					<SendIcon /> Send
				{/if}
			</Button>
		</div>
	</header>

	{#if error}
		<div class="border-b border-zinc-100 px-4 py-2 sm:px-6">
			<Alert tone="error">{error}</Alert>
		</div>
	{/if}

	<div class="flex flex-1 flex-col overflow-y-auto">
		{#if init.senders.length > 1}
			<div class="flex items-center gap-2 border-b border-zinc-100 px-4 py-1.5 sm:px-6">
				<label for="from" class="w-12 shrink-0 text-sm text-zinc-500">From</label>
				<select
					id="from"
					bind:value={
						() => keyOf(sender),
						(key) => {
							const s = init.senders.find((x) => keyOf(x) === key);
							if (!s) return;
							accountId = s.accountId;
							identityId = s.identityId;
						}
					}
					class="h-8 min-w-0 flex-1 bg-transparent text-sm focus:outline-none"
				>
					{#each init.senders as s (keyOf(s))}
						<option value={keyOf(s)}>{s.name ? `${s.name} <${s.email}>` : s.email}</option>
					{/each}
				</select>
			</div>
		{:else}
			<p class="sr-only">From {sender.email}</p>
		{/if}
		<div class="relative">
			<RecipientInput
				bind:this={fields[0]}
				label="To"
				bind:value={to}
				autofocus={mode !== 'reply' && mode !== 'replyAll'}
			/>
			{#if !showCc}
				<button
					type="button"
					class="absolute top-2.5 right-4 text-xs font-medium text-zinc-500 hover:text-zinc-900 sm:right-6"
					onclick={() => (showCc = true)}
				>
					Cc / Bcc
				</button>
			{/if}
		</div>
		{#if showCc}
			<RecipientInput bind:this={fields[1]} label="Cc" bind:value={cc} />
			<RecipientInput bind:this={fields[2]} label="Bcc" bind:value={bcc} />
		{/if}
		<div class="flex items-center gap-2 border-b border-zinc-100 px-4 py-1.5 sm:px-6">
			<label for="subject" class="w-12 shrink-0 text-sm text-zinc-500">Subject</label>
			<input
				id="subject"
				bind:value={subject}
				class="h-8 min-w-0 flex-1 bg-transparent text-sm font-medium focus:outline-none"
				autocomplete="off"
			/>
		</div>

		<!-- svelte-ignore a11y_autofocus -->
		<textarea
			bind:value={body}
			aria-label="Message"
			autofocus={mode === 'reply' || mode === 'replyAll'}
			class="min-h-60 w-full flex-1 resize-none px-4 py-4 text-sm leading-relaxed text-zinc-900 focus:outline-none sm:px-6"
			{@attach (node: HTMLTextAreaElement) => {
				// replies start above the quote
				if (mode === 'reply' || mode === 'replyAll' || mode === 'forward')
					node.setSelectionRange(0, 0);
			}}></textarea>

		<div class="flex flex-wrap items-center gap-2 border-t border-zinc-100 px-4 py-3 sm:px-6">
			{#each attachments as a (a.id)}
				<span
					class="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 py-1 pr-1 pl-2.5 text-sm"
				>
					<PaperclipIcon class="size-3.5 text-zinc-400" />
					<span class="max-w-48 truncate" title={a.name}>{a.name}</span>
					<span class="text-xs text-zinc-500">{fileSize(a.size)}</span>
					<button
						type="button"
						class="grid size-6 place-items-center rounded text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
						aria-label="Remove {a.name}"
						onclick={() => (attachments = attachments.filter((x) => x.id !== a.id))}
					>
						<XIcon class="size-3.5" />
					</button>
				</span>
			{/each}
			{#each uploading as p (p.key)}
				<span
					class="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-zinc-300 px-2.5 py-1 text-sm text-zinc-500"
				>
					<LoaderCircleIcon class="size-3.5 animate-spin" />
					<span class="max-w-48 truncate">{p.name}</span>
				</span>
			{/each}
			<label
				class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
			>
				<PaperclipIcon class="size-4" /> Attach files
				<input
					type="file"
					multiple
					class="sr-only"
					onchange={(e) => {
						const input = e.currentTarget;
						if (input.files?.length) void upload([...input.files]);
						input.value = '';
					}}
				/>
			</label>
			<span class="ml-auto text-xs text-zinc-400 max-sm:hidden">from {sender.email}</span>
		</div>
	</div>

	{#if dragging}
		<div
			class="pointer-events-none absolute inset-2 grid place-items-center rounded-xl border-2 border-dashed border-indigo-400 bg-indigo-50/80 text-sm font-medium text-indigo-700"
		>
			Drop files to attach them
		</div>
	{/if}
</form>
