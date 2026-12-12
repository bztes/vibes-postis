import { resolve } from '$app/paths';
import type { View } from './schemas.js';

/** Link to a folder, or to a message in it. */
export const mailHref = (folder: number, message?: number) =>
	resolve('/(app)/mail/[folder]/[[message]]', {
		folder: String(folder),
		message: message ? String(message) : undefined
	});

/** Link to the search of one account, or to a message found there. Add `?q=…`. */
export const accountSearchHref = (account: string, message?: number) =>
	resolve('/(app)/accounts/[account]/search/[[message]]', {
		account,
		message: message ? String(message) : undefined
	});

/** Link to a view, or to a message in it. */
export const viewHref = (view: View, message?: number) =>
	'folder' in view ? mailHref(view.folder, message) : accountSearchHref(view.account, message);

export type ComposeParams = {
	reply?: number;
	/** with `reply`: reply to everyone */
	all?: boolean;
	forward?: number;
	draft?: number;
	account?: string;
	to?: string;
};

/** Link to the message editor: a new message, a reply, a forward or a draft. */
export function composeHref(params: ComposeParams = {}) {
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value !== undefined && value !== false)
			search.set(key, value === true ? '1' : String(value));
	}
	return resolve(`/(app)/compose?${search.toString()}`);
}
