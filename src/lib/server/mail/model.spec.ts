import { describe, expect, it } from 'vitest';
import { folderModel, gmailModel, mailboxModel } from './model';

const f = (specialUse: string | null) => ({ specialUse });

describe('mailboxModel', () => {
	it('detects Gmail', () => {
		expect(mailboxModel(new Set(['IMAP4rev1', 'X-GM-EXT-1']))).toBe(gmailModel);
		expect(mailboxModel(new Set(['IMAP4rev1', 'MOVE']))).toBe(folderModel);
	});
});

describe('folderModel', () => {
	it('always moves', () => {
		expect(folderModel.copyOnly(f('\\All'), f('\\Inbox'))).toBe(false);
	});

	it('searches every folder', () => {
		const folders = [f('\\Inbox'), f('\\All'), f(null)];
		expect(folderModel.searchScope(folders)).toEqual(folders);
	});
});

describe('gmailModel', () => {
	it('archives to All Mail when there is no Archive folder', () => {
		expect(gmailModel.archiveUses).toEqual(['\\Archive', '\\All']);
	});

	it('only copies out of All Mail, except to Trash and Spam', () => {
		expect(gmailModel.copyOnly(f('\\All'), f('\\Inbox'))).toBe(true);
		expect(gmailModel.copyOnly(f('\\All'), f(null))).toBe(true);
		expect(gmailModel.copyOnly(f('\\All'), f('\\Trash'))).toBe(false);
		expect(gmailModel.copyOnly(f('\\All'), f('\\Junk'))).toBe(false);
		expect(gmailModel.copyOnly(f('\\Inbox'), f('\\All'))).toBe(false);
	});

	it('searches All Mail, Trash and Spam', () => {
		const folders = [f('\\Inbox'), f('\\All'), f('\\Trash'), f('\\Junk'), f('\\Sent'), f(null)];
		expect(gmailModel.searchScope(folders)).toEqual([f('\\All'), f('\\Trash'), f('\\Junk')]);
	});

	it('searches every folder when All Mail is hidden', () => {
		const folders = [f('\\Inbox'), f('\\Trash'), f(null)];
		expect(gmailModel.searchScope(folders)).toEqual(folders);
	});
});
