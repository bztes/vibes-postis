<script lang="ts">
	import { untrack } from 'svelte';
	import { Editor, type ChainedCommands } from '@tiptap/core';
	import { TextSelection, type EditorState } from '@tiptap/pm/state';
	import StarterKit from '@tiptap/starter-kit';
	import { Paragraph } from '@tiptap/extension-paragraph';
	import { Markdown } from '@tiptap/markdown';
	import BoldIcon from '@lucide/svelte/icons/bold';
	import ItalicIcon from '@lucide/svelte/icons/italic';
	import StrikethroughIcon from '@lucide/svelte/icons/strikethrough';
	import CodeIcon from '@lucide/svelte/icons/code';
	import LinkIcon from '@lucide/svelte/icons/link';
	import Heading2Icon from '@lucide/svelte/icons/heading-2';
	import ListIcon from '@lucide/svelte/icons/list';
	import ListOrderedIcon from '@lucide/svelte/icons/list-ordered';
	import TextQuoteIcon from '@lucide/svelte/icons/text-quote';
	import SquareCodeIcon from '@lucide/svelte/icons/square-code';
	import { Button } from '#lib/components/ui/index.js';
	import { MARKDOWN_OPTIONS, escapeLineStart } from '#lib/markdown.js';

	let {
		value,
		onchange,
		autofocus = false,
		roomAbove = false,
		label = 'Message'
	}: {
		/** Markdown to start with; later changes are not loaded */
		value: string;
		/** called with the Markdown after every edit */
		onchange: (markdown: string) => void;
		autofocus?: boolean;
		/** start with an empty line above the content (replies, forwards) */
		roomAbove?: boolean;
		label?: string;
	} = $props();

	let editor = $state.raw<Editor | null>(null);
	// replaced on every transaction (written, never read here), so the toolbar shows what is active
	let current = $state.raw<EditorState | null>(null);

	/**
	 * TipTap escapes `*`, `_`, `[` and the like, but not what only counts at the
	 * start of a line: a quoted "-- " signature would come back as a heading,
	 * "1. " as a list, four spaces as code. Marks never start with those, so
	 * every line of a paragraph's Markdown is escaped at its start.
	 */
	const TextParagraph = Paragraph.extend({
		renderMarkdown(node, h, ctx) {
			return this.parent!(node, h, ctx).split('\n').map(escapeLineStart).join('\n');
		}
	});

	function mount(node: HTMLElement) {
		const props = untrack(() => ({ value, label, roomAbove, autofocus }));
		const e = new Editor({
			element: node,
			extensions: [
				StarterKit.configure({
					paragraph: false,
					// Markdown has no underline
					underline: false,
					link: { openOnClick: false, autolink: true, defaultProtocol: 'https' }
				}),
				TextParagraph,
				Markdown.configure({ markedOptions: MARKDOWN_OPTIONS })
			],
			content: props.value,
			contentType: 'markdown',
			editorProps: {
				attributes: {
					class: 'md-content',
					role: 'textbox',
					'aria-multiline': 'true',
					'aria-label': props.label
				}
			},
			onUpdate: ({ editor }) => onchange(editor.getMarkdown()),
			onTransaction: ({ editor }) => (current = editor.state)
		});

		if (props.roomAbove) {
			// not an edit: the message only counts as changed once you type
			const { state } = e;
			const tr = state.tr
				.insert(0, state.schema.nodes.paragraph.create())
				.setMeta('preventUpdate', true)
				.setMeta('addToHistory', false);
			tr.setSelection(TextSelection.create(tr.doc, 1));
			e.view.dispatch(tr);
		}
		if (props.autofocus) e.commands.focus(props.roomAbove ? 'start' : 'end');

		editor = e;
		return () => {
			editor = null;
			e.destroy();
		};
	}

	function editLink(e: Editor) {
		const previous = e.getAttributes('link').href as string | undefined;
		const href = prompt('Link address', previous ?? 'https://')?.trim();
		if (href === undefined) return;
		const chain = e.chain().focus().extendMarkRange('link');
		if (!href || href === 'https://') chain.unsetLink().run();
		else chain.setLink({ href }).run();
	}

	type Tool = { label: string; icon: typeof BoldIcon; name: string; run: (e: Editor) => void };
	const toggle = (command: (c: ChainedCommands) => ChainedCommands) => (e: Editor) =>
		command(e.chain().focus()).run();

	const inline: Tool[] = [
		{ label: 'Bold (Ctrl+B)', icon: BoldIcon, name: 'bold', run: toggle((c) => c.toggleBold()) },
		{
			label: 'Italic (Ctrl+I)',
			icon: ItalicIcon,
			name: 'italic',
			run: toggle((c) => c.toggleItalic())
		},
		{
			label: 'Strikethrough',
			icon: StrikethroughIcon,
			name: 'strike',
			run: toggle((c) => c.toggleStrike())
		},
		{ label: 'Code', icon: CodeIcon, name: 'code', run: toggle((c) => c.toggleCode()) },
		{ label: 'Link', icon: LinkIcon, name: 'link', run: editLink }
	];
	const blocks: Tool[] = [
		{
			label: 'Heading',
			icon: Heading2Icon,
			name: 'heading',
			run: toggle((c) => c.toggleHeading({ level: 2 }))
		},
		{
			label: 'Bulleted list',
			icon: ListIcon,
			name: 'bulletList',
			run: toggle((c) => c.toggleBulletList())
		},
		{
			label: 'Numbered list',
			icon: ListOrderedIcon,
			name: 'orderedList',
			run: toggle((c) => c.toggleOrderedList())
		},
		{
			label: 'Quote',
			icon: TextQuoteIcon,
			name: 'blockquote',
			run: toggle((c) => c.toggleBlockquote())
		},
		{
			label: 'Code block',
			icon: SquareCodeIcon,
			name: 'codeBlock',
			run: toggle((c) => c.toggleCodeBlock())
		}
	];
</script>

{#snippet toolButton(tool: Tool)}
	<!-- reading current re-checks this after every transaction -->
	{@const active = !!current && !!editor?.isActive(tool.name)}
	<Button
		type="button"
		variant="ghost"
		size="icon"
		class={active ? 'bg-raised text-fg' : ''}
		title={tool.label}
		aria-label={tool.label}
		aria-pressed={active}
		disabled={!editor}
		onmousedown={(e: MouseEvent) => e.preventDefault()}
		onclick={() => editor && tool.run(editor)}
	>
		<tool.icon />
	</Button>
{/snippet}

<div class="flex min-h-60 flex-1 flex-col">
	<div
		role="toolbar"
		aria-label="Formatting"
		class="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 border-b border-line bg-surface px-3 py-1 sm:px-5"
	>
		{#each inline as tool (tool.name)}{@render toolButton(tool)}{/each}
		<span class="mx-1 h-5 w-px bg-line" aria-hidden="true"></span>
		{#each blocks as tool (tool.name)}{@render toolButton(tool)}{/each}
	</div>
	<div class="md-editor flex flex-1 flex-col" {@attach mount}></div>
</div>

<style>
	.md-editor :global(.md-content) {
		flex: 1;
		padding: 1rem;
		font-size: 0.875rem;
		line-height: 1.625;
		color: var(--color-fg);
		outline: none;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	@media (width >= 40rem) {
		.md-editor :global(.md-content) {
			padding: 1rem 1.5rem;
		}
	}
	.md-editor :global(.md-content > * + *),
	.md-editor :global(li > * + *) {
		margin-top: 0.75em;
	}
	.md-editor :global(h1),
	.md-editor :global(h2),
	.md-editor :global(h3) {
		font-weight: 600;
		line-height: 1.3;
	}
	.md-editor :global(h1) {
		font-size: 1.5em;
	}
	.md-editor :global(h2) {
		font-size: 1.3em;
	}
	.md-editor :global(h3) {
		font-size: 1.15em;
	}
	.md-editor :global(ul) {
		list-style: disc;
		padding-left: 1.5em;
	}
	.md-editor :global(ol) {
		list-style: decimal;
		padding-left: 1.5em;
	}
	.md-editor :global(blockquote) {
		border-left: 2px solid var(--color-line);
		padding-left: 0.75em;
		color: var(--color-muted);
	}
	.md-editor :global(a) {
		color: var(--color-link);
		text-decoration: underline;
	}
	.md-editor :global(code) {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 0.9em;
		background: var(--color-raised);
		border-radius: 0.25rem;
		padding: 0.1em 0.3em;
	}
	.md-editor :global(pre) {
		background: var(--color-raised);
		border-radius: 0.375rem;
		padding: 0.5rem 0.75rem;
		overflow-x: auto;
		white-space: pre;
	}
	.md-editor :global(pre code) {
		background: none;
		padding: 0;
	}
	.md-editor :global(hr) {
		border-color: var(--color-line);
	}
</style>
