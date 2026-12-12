// Markdown rules shared by the editor (browser) and the server that renders it.

/** How Markdown is parsed everywhere: GFM, a single newline is a line break. */
export const MARKDOWN_OPTIONS = { gfm: true, breaks: true } as const;

/**
 * Escapes what only counts at the start of a line (heading, list, rule markers)
 * and turns leading indentation into no-break spaces, so it is not a code block.
 */
export const escapeLineStart = (line: string) =>
	line
		.replace(/^(\s*)([#+=-])/, '$1\\$2')
		.replace(/^(\s*\d+)([.)])/, '$1\\$2')
		.replace(/^[ \t]+/, (s) => ' '.repeat(s.replace(/\t/g, '    ').length));
