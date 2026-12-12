<script module lang="ts">
	import { tv, type VariantProps } from 'tailwind-variants';

	export const badge = tv({
		base: 'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3',
		variants: {
			tone: {
				neutral: 'bg-raised text-muted',
				primary: 'bg-primary/15 text-link',
				solid: 'bg-primary text-primary-foreground',
				success: 'bg-success/15 text-success',
				warning: 'bg-warning/15 text-warning',
				danger: 'bg-danger/15 text-danger'
			}
		},
		defaultVariants: { tone: 'neutral' }
	});
	export type BadgeVariants = VariantProps<typeof badge>;
</script>

<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';

	let {
		tone,
		class: className,
		children,
		...rest
	}: BadgeVariants & Omit<HTMLAttributes<HTMLSpanElement>, 'class'> & { class?: string } = $props();
</script>

<span class={badge({ tone, class: className })} {...rest}>{@render children?.()}</span>
