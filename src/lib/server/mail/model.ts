// How an account's server stores messages. The rest of the code asks the
// model instead of checking for a provider; this is the only place that knows
// about providers.
//
// folders: most IMAP servers. A message lives in one folder; a copy in another
//          folder is a separate message with its own flags.
// gmail:   Gmail has labels, not folders. Each message is stored once and every
//          label (Inbox too) shows up as a folder. The \All folder (All Mail) holds every message that
//          is not in Trash or Spam; removing a message from it removes it from
//          every label.

type WithUse = { specialUse: string | null };

export type MailboxModel = {
	kind: 'folders' | 'gmail';
	/** Special uses that can serve as the archive, best first. */
	archiveUses: string[];
	/** Flags belong to the message, so its copies in other folders change with it. */
	sharedFlags: boolean;
	/** Moving from `source` to `target` must only copy (add a label), not remove. */
	copyOnly(source: WithUse, target: WithUse): boolean;
	/** The folders to search for a whole account: each message in one of them once. */
	searchScope<T extends WithUse>(folders: T[]): T[];
};

export const folderModel: MailboxModel = {
	kind: 'folders',
	archiveUses: ['\\Archive'],
	sharedFlags: false,
	copyOnly: () => false,
	searchScope: (folders) => folders
};

const SEARCH_USES = ['\\All', '\\Trash', '\\Junk'];

export const gmailModel: MailboxModel = {
	kind: 'gmail',
	archiveUses: ['\\Archive', '\\All'],
	sharedFlags: true,
	// Trash and Spam take the message out of All Mail by design
	copyOnly: (source, target) =>
		source.specialUse === '\\All' &&
		target.specialUse !== '\\Trash' &&
		target.specialUse !== '\\Junk',
	searchScope: (folders) =>
		// with All Mail hidden from IMAP, the labels are all there is
		folders.some((f) => f.specialUse === '\\All')
			? folders.filter((f) => SEARCH_USES.includes(f.specialUse ?? ''))
			: folders
};

/** The model for a server, from its IMAP capabilities. */
export function mailboxModel(capabilities: { has(name: string): boolean }): MailboxModel {
	return capabilities.has('X-GM-EXT-1') ? gmailModel : folderModel;
}
