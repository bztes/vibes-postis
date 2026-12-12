import type { Component } from 'svelte';
import ArchiveIcon from '@lucide/svelte/icons/archive';
import InboxIcon from '@lucide/svelte/icons/inbox';
import ShieldAlertIcon from '@lucide/svelte/icons/shield-alert';
import Trash2Icon from '@lucide/svelte/icons/trash-2';
import type { MoveTarget } from '#lib/remote/mail.remote.js';

/** Already archived: Gmail's All Mail counts as the archive. */
export const isArchive = (use: string | null) => use === '\\Archive' || use === '\\All';

type MoveAction = {
	to: MoveTarget;
	icon: Component;
	label: string;
	/** the keyboard shortcut, as typed */
	key?: string;
	/** defaults to the label and its key */
	title?: string;
};

/** The moves offered for conversations in a folder with this special use. */
export function moveActions(use: string | null): (MoveAction & { title: string })[] {
	const del = use === '\\Trash' ? 'Delete forever' : 'Delete';
	const actions: (MoveAction | false)[] = [
		(use === '\\Junk' || use === '\\Trash') && {
			to: 'inbox',
			icon: InboxIcon,
			label: use === '\\Junk' ? 'Not junk' : 'Restore',
			title: 'Move to Inbox'
		},
		!isArchive(use) && {
			to: 'archive',
			icon: ArchiveIcon,
			label: 'Archive',
			key: 'e'
		},
		{ to: 'trash', icon: Trash2Icon, label: del, key: '#' },
		use !== '\\Junk' &&
			use !== '\\Sent' &&
			use !== '\\Drafts' && {
				to: 'junk',
				icon: ShieldAlertIcon,
				label: 'Junk',
				title: 'Move to Junk'
			}
	];
	return actions
		.filter((a) => a !== false)
		.map((a) => ({ ...a, title: a.title ?? `${a.label} (${a.key})` }));
}
