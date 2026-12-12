<script module lang="ts">
	import { tv, type VariantProps } from 'tailwind-variants';

	export const alert = tv({
		base: 'rounded-lg px-3.5 py-2.5 text-sm',
		variants: {
			tone: {
				info: 'bg-raised text-fg',
				success: 'bg-success/10 text-success',
				warning: 'bg-warning/10 text-warning',
				error: 'bg-danger/10 text-danger'
			}
		},
		defaultVariants: { tone: 'info' }
	});
	export type AlertVariants = VariantProps<typeof alert>;
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		tone,
		class: className,
		children
	}: AlertVariants & { class?: string; children: Snippet } = $props();
</script>

<div class={alert({ tone, class: className })} role={tone === 'error' ? 'alert' : 'status'}>
	{@render children()}
</div>
