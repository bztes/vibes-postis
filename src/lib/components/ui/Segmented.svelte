<!-- Pick one of a few options: a sort order, a filter, the tabs of a view. -->
<script module lang="ts">
	import { tv } from 'tailwind-variants';

	export const segmented = tv({
		slots: {
			track: 'inline-flex scrollbar-none gap-0.5 overflow-x-auto rounded-lg bg-raised p-0.5',
			item: 'h-7 shrink-0 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none disabled:opacity-50'
		},
		variants: {
			selected: {
				true: { item: 'bg-surface text-fg shadow-xs' },
				false: { item: 'text-muted hover:text-fg' }
			}
		},
		defaultVariants: { selected: false }
	});
</script>

<script lang="ts" generics="T extends string | number">
	let {
		label,
		options,
		value,
		disabled = false,
		role = 'radio',
		class: className,
		onchange
	}: {
		/** names the group for screen readers */
		label: string;
		options: readonly { value: T; label: string }[];
		value: T | null | undefined;
		disabled?: boolean;
		/** `tab` for switching the view below, `radio` for a setting */
		role?: 'radio' | 'tab';
		class?: string;
		onchange: (v: T) => void;
	} = $props();
</script>

<div
	class={segmented().track({ class: className })}
	role={role === 'tab' ? 'tablist' : 'radiogroup'}
	aria-label={label}
>
	{#each options as o (o.value)}
		{@const selected = o.value === value}
		<button
			type="button"
			{role}
			aria-checked={role === 'radio' ? selected : undefined}
			aria-selected={role === 'tab' ? selected : undefined}
			{disabled}
			class={segmented({ selected }).item()}
			onclick={() => onchange(o.value)}
		>
			{o.label}
		</button>
	{/each}
</div>
