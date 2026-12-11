<script lang="ts">
	import ForwardIcon from '@lucide/svelte/icons/forward';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import ReplyIcon from '@lucide/svelte/icons/reply';
	import ReplyAllIcon from '@lucide/svelte/icons/reply-all';
	import StarIcon from '@lucide/svelte/icons/star';
	import type { ThreadMessage } from '#lib/remote/mail.remote.js';
	import { displayName, formatAddress, fullDate, listDate } from '#lib/format.js';
	import { composeHref } from '#lib/paths.js';
	import { Badge, Button } from '#lib/components/ui/index.js';
	import MessageBody from './MessageBody.svelte';

	let {
		message: m,
		open,
		ontoggle,
		onflag
	}: {
		message: ThreadMessage;
		open: boolean;
		ontoggle: () => void;
		onflag: (id: number, flagged: boolean) => void;
	} = $props();

	const sender = $derived(m.from[0]);
	const recipients = $derived([...m.to, ...m.cc]);
</script>

<section
	class={[
		'rounded-xl border',
		open ? 'border-zinc-200 bg-white shadow-xs' : 'border-zinc-100 bg-zinc-50/60'
	]}
>
	<div class="flex items-start gap-3 px-3 py-3 sm:px-5">
		<button
			type="button"
			class="flex min-w-0 flex-1 items-start gap-3 text-left"
			aria-expanded={open}
			onclick={ontoggle}
		>
			<span
				class="grid size-9 shrink-0 place-items-center rounded-full bg-zinc-200 text-sm font-semibold text-zinc-700 uppercase"
				aria-hidden="true"
			>
				{displayName(sender).slice(0, 1) || '?'}
			</span>
			<span class="min-w-0 flex-1 text-sm">
				<span class="flex flex-wrap items-baseline gap-x-2">
					<span class={['text-zinc-900', !m.seen ? 'font-bold' : 'font-semibold']}>
						{displayName(sender) || '(unknown sender)'}
					</span>
					{#if open && sender?.name}<span class="text-zinc-500">{sender.address}</span>{/if}
					{#if m.draft}<Badge tone="warn">Draft</Badge>{/if}
					{#if m.specialUse === '\\Sent' || m.specialUse === '\\Trash' || m.specialUse === '\\Junk'}
						<Badge>{m.folderName}</Badge>
					{/if}
				</span>
				<span
					class="mt-0.5 block truncate text-zinc-500"
					title={open ? recipients.map(formatAddress).join(', ') : undefined}
				>
					to {m.to.map(displayName).join(', ') || '(nobody)'}
					{#if m.cc.length}· cc {m.cc.map(displayName).join(', ')}{/if}
				</span>
			</span>
		</button>
		<time
			class="shrink-0 pt-0.5 text-xs text-zinc-500"
			datetime={m.date.toISOString()}
			title={fullDate(m.date)}
		>
			{open ? fullDate(m.date) : listDate(m.date)}
		</time>
		<button
			type="button"
			class={[
				'-mt-1 grid size-7 shrink-0 place-items-center rounded-md hover:bg-zinc-100',
				m.flagged ? 'text-amber-500' : 'text-zinc-300 hover:text-zinc-500'
			]}
			aria-label={m.flagged ? 'Remove star' : 'Star'}
			aria-pressed={m.flagged}
			onclick={() => onflag(m.id, !m.flagged)}
		>
			<StarIcon class={['size-4', m.flagged && 'fill-current']} />
		</button>
	</div>

	{#if open}
		<svelte:boundary>
			<MessageBody id={m.id} />
			{#snippet pending()}
				<p class="flex items-center gap-2 px-5 pb-5 text-sm text-zinc-500 sm:pl-17">
					<LoaderCircleIcon class="size-4 animate-spin" /> Loading…
				</p>
			{/snippet}
			{#snippet failed(e, retry)}
				<p class="px-5 pb-5 text-sm text-zinc-600 sm:pl-17">
					{(e as { body?: { message?: string } }).body?.message ?? 'Could not load this message.'}
					<button class="font-medium text-zinc-900 underline" onclick={retry}>Try again</button>
				</p>
			{/snippet}
		</svelte:boundary>
		<div class="flex flex-wrap gap-1 border-t border-zinc-100 px-3 py-2 sm:px-5">
			{#if m.draft}
				<Button size="sm" variant="ghost" href={composeHref({ draft: m.id })}>
					<PencilIcon /> Edit draft
				</Button>
			{:else}
				<Button size="sm" variant="ghost" href={composeHref({ reply: m.id })}>
					<ReplyIcon /> Reply
				</Button>
				{#if recipients.length > 1 || m.cc.length}
					<Button size="sm" variant="ghost" href={composeHref({ reply: m.id, all: true })}>
						<ReplyAllIcon /> Reply all
					</Button>
				{/if}
				<Button size="sm" variant="ghost" href={composeHref({ forward: m.id })}>
					<ForwardIcon /> Forward
				</Button>
			{/if}
		</div>
	{/if}
</section>
