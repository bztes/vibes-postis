/**
 * Appearance: light / dark and the accent color scheme. Each user picks their own; the server
 * writes it into `<html>` (see app.html and hooks.server.ts) so the first paint is right. The
 * colors live in `[data-scheme]` in routes/layout.css, the same schemes as Tavla.
 */
export const THEME_OPTIONS = [
	{ value: 'system', label: 'System' },
	{ value: 'light', label: 'Light' },
	{ value: 'dark', label: 'Dark' }
] as const;
export type ThemeChoice = (typeof THEME_OPTIONS)[number]['value'];
export const THEMES = THEME_OPTIONS.map((t) => t.value) as [ThemeChoice, ...ThemeChoice[]];

export const SCHEMES = [
	{ id: 'amber', label: 'Amber' },
	{ id: 'rose', label: 'Rose' },
	{ id: 'pink', label: 'Pink' },
	{ id: 'fuchsia', label: 'Fuchsia' },
	{ id: 'violet', label: 'Violet' },
	{ id: 'blue', label: 'Blue' },
	{ id: 'sky', label: 'Sky' },
	{ id: 'teal', label: 'Teal' },
	{ id: 'green', label: 'Green' },
	{ id: 'lime', label: 'Lime' },
	{ id: 'gold', label: 'Gold' },
	{ id: 'slate', label: 'Slate' }
] as const;
export type SchemeId = (typeof SCHEMES)[number]['id'];
export const SCHEME_IDS = SCHEMES.map((s) => s.id) as [SchemeId, ...SchemeId[]];

export const APPEARANCE_DEFAULTS = { theme: 'system', scheme: 'amber' } as const satisfies {
	theme: ThemeChoice;
	scheme: SchemeId;
};

/**
 * Shows a theme and scheme on this page right away. app.html watches these attributes and
 * the system setting, and switches `.dark` and the theme color to match.
 */
export function applyAppearance(theme: ThemeChoice, scheme: SchemeId) {
	const root = document.documentElement;
	root.dataset.theme = theme;
	root.dataset.scheme = scheme;
}
