<script module lang="ts">
	import { tv } from 'tailwind-variants';

	export const card = tv({
		slots: {
			root: 'overflow-hidden rounded-xl border border-line bg-surface shadow-xs',
			header: 'flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4',
			title: 'text-base font-semibold text-fg',
			description: 'mt-0.5 text-sm text-muted',
			body: 'p-5'
		},
		variants: {
			flush: { true: { body: 'p-0' } }
		}
	});
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		description,
		actions,
		flush = false,
		class: className,
		bodyClass,
		children
	}: {
		title?: string;
		description?: string;
		actions?: Snippet;
		flush?: boolean;
		class?: string;
		bodyClass?: string;
		children: Snippet;
	} = $props();

	const s = $derived(card({ flush }));
</script>

<section class={s.root({ class: className })}>
	{#if title || actions}
		<header class={s.header()}>
			<div class="min-w-0">
				{#if title}<h2 class={s.title()}>{title}</h2>{/if}
				{#if description}<p class={s.description()}>{description}</p>{/if}
			</div>
			{#if actions}<div class="flex items-center gap-2">{@render actions()}</div>{/if}
		</header>
	{/if}
	<div class={s.body({ class: bodyClass })}>
		{@render children()}
	</div>
</section>
