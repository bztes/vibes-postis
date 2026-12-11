<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/icon.svg';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} type="image/svg+xml" />
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
	<meta name="theme-color" content="#4f46e5" />
	<title>Postis</title>
</svelte:head>

{@render children()}
