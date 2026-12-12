<!-- A native select styled like Input. -->
<script lang="ts" generics="T extends string">
	import type { HTMLSelectAttributes } from 'svelte/elements';
	import { input, type InputVariants } from './styles';

	let {
		class: className,
		size,
		options,
		value = $bindable(),
		...rest
	}: Omit<HTMLSelectAttributes, 'class' | 'value' | 'size'> &
		Omit<InputVariants, 'mono'> & {
			class?: string;
			options: readonly { value: T; label: string }[];
			value?: T;
		} = $props();
</script>

<select class={input({ size, class: ['pr-8', className] })} bind:value {...rest}>
	{#each options as o (o.value)}
		<option value={o.value}>{o.label}</option>
	{/each}
</select>
