<script lang="ts">
	import { page } from '$app/state';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import Composer from '#lib/components/mail/Composer.svelte';
	import { composeStart } from '#lib/remote/compose.remote.js';

	const params = $derived(page.url.searchParams);
	const num = (key: string) => {
		const n = Number(params.get(key));
		return Number.isInteger(n) && n > 0 ? n : null;
	};

	/** ?reply=ID[&all=1] · ?forward=ID · ?draft=ID · ?account=…&to=… */
	const input = $derived.by(() => {
		const reply = num('reply');
		const forward = num('forward');
		const draft = num('draft');
		if (reply) return { mode: params.has('all') ? 'replyAll' : 'reply', id: reply } as const;
		if (forward) return { mode: 'forward', id: forward } as const;
		if (draft) return { mode: 'draft', id: draft } as const;
		return {
			mode: 'new',
			accountId: params.get('account') ?? undefined,
			to: params.get('to') ?? undefined
		} as const;
	});
	const key = $derived(JSON.stringify(input));
</script>

<svelte:head><title>Write · Postis</title></svelte:head>

{#key key}
	<svelte:boundary>
		<Composer start={await composeStart(input)} mode={input.mode} />
		{#snippet pending()}
			<p class="flex h-full items-center justify-center gap-2 text-sm text-zinc-500">
				<LoaderCircleIcon class="size-4 animate-spin" /> Loading…
			</p>
		{/snippet}
		{#snippet failed(e, retry)}
			<div class="grid h-full place-items-center p-6 text-center text-sm text-zinc-600">
				<div>
					<p>{(e as { body?: { message?: string } }).body?.message ?? 'Could not open this.'}</p>
					<button class="mt-2 font-medium text-zinc-900 underline" onclick={retry}>
						Try again
					</button>
				</div>
			</div>
		{/snippet}
	</svelte:boundary>
{/key}
