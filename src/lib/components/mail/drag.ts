import type { MoveTarget } from '#lib/remote/mail.remote.js';

/**
 * The conversation being dragged from the message list onto a sidebar folder.
 * Only read in event handlers, so it needs no reactivity.
 */
export const drag: {
	current: { folderId: number; move: (to: MoveTarget) => void } | null;
} = { current: null };
