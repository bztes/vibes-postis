<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { input, type InputVariants } from './styles';

	let {
		class: className,
		size,
		mono,
		suffix,
		value = $bindable(),
		ref = $bindable(),
		...rest
	}: Omit<HTMLInputAttributes, 'class' | 'value' | 'size'> &
		InputVariants & {
			class?: string;
			/** a unit or domain shown attached to the right edge */
			suffix?: string;
			value?: string | number | null;
			ref?: HTMLInputElement;
		} = $props();
</script>

{#if suffix}
	<div class="flex items-stretch">
		<input
			bind:this={ref}
			class={input({ size, mono, class: ['rounded-r-none', className] })}
			bind:value
			{...rest}
		/>
		<span
			class="flex items-center rounded-r-lg border border-l-0 border-line bg-raised px-3 text-sm text-muted"
		>
			{suffix}
		</span>
	</div>
{:else}
	<input bind:this={ref} class={input({ size, mono, class: className })} bind:value {...rest} />
{/if}
