<script lang="ts">
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';
	import Spinner from './Spinner.svelte';
	import { button, type ButtonVariants } from './styles';

	type Props = ButtonVariants & { class?: string } & (
			| ({ href: string } & Omit<HTMLAnchorAttributes, 'class'>)
			| ({ href?: undefined; loading?: boolean } & Omit<HTMLButtonAttributes, 'class'>)
		);

	let { variant, size, class: className, children, ...rest }: Props = $props();
</script>

{#if rest.href !== undefined}
	<!-- callers pass hrefs built with resolve() -->
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
	<a class={button({ variant, size, class: className })} {...rest as HTMLAnchorAttributes}>
		{@render children?.()}
	</a>
{:else}
	{@const { loading, disabled, ...attrs } = rest as HTMLButtonAttributes & { loading?: boolean }}
	<button
		class={button({ variant, size, class: className })}
		disabled={disabled || loading}
		aria-busy={loading || undefined}
		{...attrs}
	>
		{#if loading}<Spinner />{/if}
		{@render children?.()}
	</button>
{/if}
