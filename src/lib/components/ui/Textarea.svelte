<script lang="ts">
	import type { HTMLTextareaAttributes } from 'svelte/elements';
	import { input } from './styles';

	let {
		class: className,
		value = $bindable(),
		...rest
	}: Omit<HTMLTextareaAttributes, 'class'> & { class?: string } = $props();
</script>

<textarea
	class={input({ class: ['h-auto min-h-20 resize-y py-2', className] })}
	bind:value
	{...rest}></textarea>
