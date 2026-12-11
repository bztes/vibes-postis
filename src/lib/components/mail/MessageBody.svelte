<script lang="ts">
	import { browser } from '$app/env';
	import { resolve } from '$app/paths';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import ImageIcon from '@lucide/svelte/icons/image';
	import PaperclipIcon from '@lucide/svelte/icons/paperclip';
	import { getMessage } from '#lib/remote/mail.remote.js';
	import { fileSize, formatAddress } from '#lib/format.js';
	import MailFrame from './MailFrame.svelte';
	import { hasRemoteContent } from './html.js';

	let { id }: { id: number } = $props();

	const msg = $derived(await getMessage(id));
	let allowRemote = $state(false);
	const remote = $derived(hasRemoteContent(msg.html));
	const sender = $derived(msg.from[0]);
</script>

<div class="px-3 pb-4 sm:px-5 sm:pl-17">
	{#if msg.replyTo.length && msg.replyTo[0].address !== sender?.address}
		<p class="mb-3 truncate text-sm text-zinc-500">
			reply to {msg.replyTo.map(formatAddress).join(', ')}
		</p>
	{/if}

	{#if remote && !allowRemote}
		<div
			class="mb-4 flex items-center gap-3 rounded-lg bg-zinc-100 px-3.5 py-2 text-sm text-zinc-600"
		>
			<ImageIcon class="size-4 shrink-0" />
			<span class="flex-1">
				Remote images are blocked, so the sender can't see that you opened this.
			</span>
			<button
				class="font-medium text-zinc-900 hover:underline"
				onclick={() => (allowRemote = true)}
			>
				Show images
			</button>
		</div>
	{/if}

	{#if browser}
		<MailFrame html={msg.html} {allowRemote} />
	{/if}

	{#if msg.attachments.length}
		<section class="mt-5">
			<h2 class="mb-2 flex items-center gap-1.5 text-sm font-medium text-zinc-700">
				<PaperclipIcon class="size-4" />
				{msg.attachments.length} attachment{msg.attachments.length === 1 ? '' : 's'}
			</h2>
			<ul class="flex flex-wrap gap-2">
				{#each msg.attachments as a (a.index)}
					{@const href = resolve('/attachments/[message]/[index]', {
						message: String(msg.id),
						index: String(a.index)
					})}
					<li class="flex items-center rounded-lg border border-zinc-200 text-sm">
						<a
							{href}
							target="_blank"
							rel="noopener"
							class="max-w-64 truncate px-3 py-2 hover:underline"
							title={a.filename}
						>
							{a.filename}
							<span class="text-xs text-zinc-500">{fileSize(a.size)}</span>
						</a>
						<a
							href="{href}?download"
							download={a.filename}
							class="grid size-9 place-items-center border-l border-zinc-200 text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900"
							aria-label="Download {a.filename}"
						>
							<DownloadIcon class="size-4" />
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>
