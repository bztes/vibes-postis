<!-- Light / dark and the accent color: shown at once, saved for the user on every device. -->
<script lang="ts">
	import CheckIcon from '@lucide/svelte/icons/check';
	import { getMe } from '#lib/remote/auth.remote.js';
	import { setAppearance } from '#lib/remote/appearance.remote.js';
	import { Alert, Card, Segmented } from '#lib/components/ui/index.js';
	import {
		applyAppearance,
		SCHEMES,
		THEME_OPTIONS,
		type SchemeId,
		type ThemeChoice
	} from '#lib/theme.js';

	const me = $derived(await getMe());
	/** the choice just made, until the server has it */
	let pending = $state<{ theme: ThemeChoice; scheme: SchemeId } | null>(null);
	const current = $derived(pending ?? { theme: me.theme, scheme: me.scheme });
	let error = $state('');

	async function choose(change: Partial<{ theme: ThemeChoice; scheme: SchemeId }>) {
		const previous = current;
		const next = { ...current, ...change };
		pending = next;
		error = '';
		applyAppearance(next.theme, next.scheme);
		try {
			await setAppearance(next);
		} catch {
			applyAppearance(previous.theme, previous.scheme);
			error = 'Could not save the appearance';
		} finally {
			pending = null;
		}
	}
</script>

<Card title="Appearance" description="For you, on every device you sign in on.">
	<div class="grid gap-5">
		<div class="grid gap-2">
			<span class="text-sm font-medium">Theme</span>
			<Segmented
				label="Theme"
				class="justify-self-start"
				options={THEME_OPTIONS}
				value={current.theme}
				onchange={(theme: ThemeChoice) => choose({ theme })}
			/>
		</div>
		<div class="grid gap-2">
			<span id="scheme-label" class="text-sm font-medium">Color</span>
			<div
				class="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2"
				role="radiogroup"
				aria-labelledby="scheme-label"
			>
				{#each SCHEMES as s (s.id)}
					{@const active = current.scheme === s.id}
					<button
						type="button"
						role="radio"
						aria-checked={active}
						data-scheme={s.id}
						class={[
							'grid justify-items-center gap-1.5 rounded-lg border p-2 transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none',
							active ? 'border-primary bg-primary/5' : 'border-line hover:bg-raised'
						]}
						onclick={() => choose({ scheme: s.id })}
					>
						<span
							class="grid size-8 place-items-center rounded-full bg-accent-500 text-white ring-3 ring-accent-200 dark:ring-accent-900"
						>
							{#if active}<CheckIcon class="size-4" />{/if}
						</span>
						<span class="text-xs font-medium">{s.label}</span>
					</button>
				{/each}
			</div>
		</div>
		{#if error}<Alert tone="error">{error}</Alert>{/if}
	</div>
</Card>
