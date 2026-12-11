<!--
	Addresses as chips. Typing a comma, Enter or leaving the field turns the
	text into addresses; suggestions come from people in your mail.
-->
<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { contacts } from '#lib/remote/compose.remote.js';

	type Address = { name: string; address: string };

	let {
		label,
		value = $bindable(),
		autofocus = false
	}: { label: string; value: Address[]; autofocus?: boolean } = $props();

	let text = $state('');
	let suggestions = $state.raw<Address[]>([]);
	let active = $state(0);
	let input = $state<HTMLInputElement>();
	const listId = $props.id();

	const valid = (a: Address) => /^[^@\s<>,;"]+@[^@\s<>,;"]+\.[^@\s<>,;"]+$/.test(a.address);

	function parse(s: string): Address[] {
		return s
			.split(/[,;\n]/)
			.map((part) => part.trim())
			.filter(Boolean)
			.map((part) => {
				const m = part.match(/^"?([^"<]*?)"?\s*<([^>]+)>$/);
				return m ? { name: m[1].trim(), address: m[2].trim() } : { name: '', address: part };
			});
	}

	function add(list: Address[]) {
		const known = new Set(value.map((a) => a.address.toLowerCase()));
		value = [...value, ...list.filter((a) => !known.has(a.address.toLowerCase()))];
		text = '';
		suggestions = [];
	}

	/** Turns typed text into addresses, e.g. before sending. Suggestions keep focus (mousedown). */
	export function commit() {
		lookup++;
		if (text.trim()) add(parse(text));
		suggestions = [];
	}

	let lookup = 0;
	async function suggest() {
		const q = text.trim();
		const n = ++lookup;
		if (q.length < 2) {
			suggestions = [];
			return;
		}
		await new Promise((r) => setTimeout(r, 150));
		if (n !== lookup) return;
		try {
			const found = await contacts(q);
			if (n !== lookup) return;
			const taken = new Set(value.map((a) => a.address.toLowerCase()));
			suggestions = found.filter((a) => !taken.has(a.address));
			active = 0;
		} catch {
			suggestions = [];
		}
	}

	function onkeydown(e: KeyboardEvent) {
		if (suggestions.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
			e.preventDefault();
			active =
				(active + (e.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length;
		} else if (e.key === 'Enter' || e.key === ',' || e.key === ';' || (e.key === 'Tab' && text)) {
			if (suggestions.length && e.key !== ',' && e.key !== ';') {
				e.preventDefault();
				add([suggestions[active]]);
			} else if (text.trim()) {
				e.preventDefault();
				add(parse(text));
			}
		} else if (e.key === 'Backspace' && !text && value.length) {
			value = value.slice(0, -1);
		} else if (e.key === 'Escape' && suggestions.length) {
			e.stopPropagation();
			suggestions = [];
		}
	}

	function onpaste(e: ClipboardEvent) {
		const pasted = e.clipboardData?.getData('text') ?? '';
		if (/[,;\n]/.test(pasted)) {
			e.preventDefault();
			add(parse(text + pasted));
		}
	}
</script>

<div class="relative flex items-start gap-2 border-b border-zinc-100 px-4 py-1.5 sm:px-6">
	<label for="{listId}-input" class="w-12 shrink-0 py-1.5 text-sm text-zinc-500">{label}</label>
	<div class="flex min-w-0 flex-1 flex-wrap items-center gap-1">
		{#each value as a, i (a.address)}
			<span
				class={[
					'inline-flex max-w-full items-center gap-1 rounded-md py-0.5 pr-0.5 pl-2 text-sm',
					valid(a) ? 'bg-zinc-100 text-zinc-800' : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
				]}
				title={valid(a) ? a.address : `${a.address} is not a valid address`}
			>
				<span class="truncate">{a.name || a.address}</span>
				<button
					type="button"
					class="grid size-5 place-items-center rounded text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700"
					aria-label="Remove {a.address}"
					onclick={() => (value = value.filter((_, j) => j !== i))}
				>
					<XIcon class="size-3" />
				</button>
			</span>
		{/each}
		<!-- svelte-ignore a11y_autofocus -->
		<input
			bind:this={input}
			bind:value={text}
			id="{listId}-input"
			type="text"
			{autofocus}
			autocomplete="off"
			spellcheck="false"
			role="combobox"
			aria-expanded={suggestions.length > 0}
			aria-controls="{listId}-list"
			aria-activedescendant={suggestions.length ? `${listId}-${active}` : undefined}
			class="h-8 min-w-40 flex-1 bg-transparent text-sm focus:outline-none"
			oninput={suggest}
			{onkeydown}
			{onpaste}
			onblur={commit}
		/>
	</div>
	{#if suggestions.length}
		<ul
			id="{listId}-list"
			role="listbox"
			class="absolute top-full right-4 left-16 z-20 mt-1 overflow-hidden rounded-lg border border-zinc-200 bg-white py-1 shadow-lg sm:left-20"
		>
			{#each suggestions as s, i (s.address)}
				<li
					id="{listId}-{i}"
					role="option"
					aria-selected={i === active}
					class={['cursor-pointer px-3 py-1.5 text-sm', i === active && 'bg-zinc-100']}
					onmousedown={(e) => {
						e.preventDefault();
						add([s]);
						input?.focus();
					}}
				>
					{#if s.name}<span class="text-zinc-900">{s.name}</span>{/if}
					<span class="text-zinc-500">{s.address}</span>
				</li>
			{/each}
		</ul>
	{/if}
</div>
