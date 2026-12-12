<script lang="ts">
	import CopyIcon from '@lucide/svelte/icons/copy';
	import ForwardIcon from '@lucide/svelte/icons/forward';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import ReplyIcon from '@lucide/svelte/icons/reply';
	import ReplyAllIcon from '@lucide/svelte/icons/reply-all';
	import StarIcon from '@lucide/svelte/icons/star';
	import type { ThreadMessage } from '#lib/remote/mail.remote.js';
	import { displayName, formatAddress, fullDate, listDate } from '#lib/format.js';
	import { composeHref } from '#lib/paths.js';
	import { Badge, Button, Spinner, contextmenu, type MenuEntry } from '#lib/components/ui/index.js';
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
	const canReplyAll = $derived(recipients.length > 1 || m.cc.length > 0);

	const menu = (): MenuEntry[] => [
		...(m.draft
			? [{ label: 'Edit draft', icon: PencilIcon, href: composeHref({ draft: m.id }) }]
			: [
					{ label: 'Reply', icon: ReplyIcon, href: composeHref({ reply: m.id }) },
					canReplyAll && {
						label: 'Reply all',
						icon: ReplyAllIcon,
						href: composeHref({ reply: m.id, all: true })
					},
					{ label: 'Forward', icon: ForwardIcon, href: composeHref({ forward: m.id }) }
				]),
		'separator',
		{
			label: m.flagged ? 'Remove star' : 'Star',
			icon: StarIcon,
			onselect: () => onflag(m.id, !m.flagged)
		},
		sender && {
			label: 'Copy sender address',
			icon: CopyIcon,
			onselect: () => void navigator.clipboard.writeText(sender.address)
		}
	];
</script>

<section
	class={[
		'rounded-xl border',
		open ? 'border-line bg-surface shadow-xs' : 'border-line bg-raised/60'
	]}
>
	<div
		class="flex items-start gap-3 rounded-t-xl px-3 py-3 data-menu-open:bg-raised sm:px-5"
		{@attach contextmenu(menu)}
	>
		<button
			type="button"
			class="flex min-w-0 flex-1 items-start gap-3 text-left"
			aria-expanded={open}
			onclick={ontoggle}
		>
			<span
				class="grid size-9 shrink-0 place-items-center rounded-full bg-primary/15 text-sm font-semibold text-link uppercase"
				aria-hidden="true"
			>
				{displayName(sender).slice(0, 1) || '?'}
			</span>
			<span class="min-w-0 flex-1 text-sm">
				<span class="flex flex-wrap items-baseline gap-x-2">
					<span class={['text-fg', !m.seen ? 'font-bold' : 'font-semibold']}>
						{displayName(sender) || '(unknown sender)'}
					</span>
					{#if open && sender?.name}<span class="text-muted">{sender.address}</span>{/if}
					{#if m.draft}<Badge tone="warning">Draft</Badge>{/if}
					{#if m.specialUse === '\\Sent' || m.specialUse === '\\Trash' || m.specialUse === '\\Junk'}
						<Badge>{m.folderName}</Badge>
					{/if}
				</span>
				<span
					class="mt-0.5 block truncate text-muted"
					title={open ? recipients.map(formatAddress).join(', ') : undefined}
				>
					to {m.to.map(displayName).join(', ') || '(nobody)'}
					{#if m.cc.length}· cc {m.cc.map(displayName).join(', ')}{/if}
				</span>
			</span>
		</button>
		<time
			class="shrink-0 pt-0.5 text-xs text-muted"
			datetime={m.date.toISOString()}
			title={fullDate(m.date)}
		>
			{open ? fullDate(m.date) : listDate(m.date)}
		</time>
		<button
			type="button"
			class={[
				'-mt-1 grid size-7 shrink-0 place-items-center rounded-md hover:bg-raised',
				m.flagged ? 'text-warning' : 'text-muted/50 hover:text-fg'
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
				<p class="flex items-center gap-2 px-5 pb-5 text-sm text-muted sm:pl-17">
					<Spinner class="size-4" /> Loading…
				</p>
			{/snippet}
			{#snippet failed(e, retry)}
				<p class="px-5 pb-5 text-sm text-muted sm:pl-17">
					{(e as { body?: { message?: string } }).body?.message ?? 'Could not load this message.'}
					<button class="font-medium text-link underline" onclick={retry}>Try again</button>
				</p>
			{/snippet}
		</svelte:boundary>
		<div class="flex flex-wrap gap-1 border-t border-line px-3 py-2 sm:px-5">
			{#if m.draft}
				<Button size="sm" variant="ghost" href={composeHref({ draft: m.id })}>
					<PencilIcon /> Edit draft
				</Button>
			{:else}
				<Button size="sm" variant="ghost" href={composeHref({ reply: m.id })}>
					<ReplyIcon /> Reply
				</Button>
				{#if canReplyAll}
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
