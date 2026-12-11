// Ownership checks: every request for a folder or message goes through here.
import { error } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/app';
import { mailAccount } from '../db/app/schema';
import { cache } from '../db/cache';
import { folder, message } from '../db/cache/schema';

export async function ownedAccount(userId: string, accountId: string) {
	const [account] = await db
		.select()
		.from(mailAccount)
		.where(and(eq(mailAccount.id, accountId), eq(mailAccount.userId, userId)));
	if (!account) error(404, 'Account not found');
	return account;
}

export async function ownedFolder(userId: string, folderId: number) {
	const [f] = await cache.select().from(folder).where(eq(folder.id, folderId));
	if (!f) error(404, 'Folder not found');
	return { folder: f, account: await ownedAccount(userId, f.accountId) };
}

export async function ownedMessage(userId: string, messageId: number) {
	const [m] = await cache.select().from(message).where(eq(message.id, messageId));
	if (!m) error(404, 'Message not found');
	return { message: m, ...(await ownedFolder(userId, m.folderId)) };
}

/** The account's folder with this special use (\Trash, \Archive, …). */
export async function folderByUse(accountId: string, specialUse: string) {
	const [f] = await cache
		.select()
		.from(folder)
		.where(and(eq(folder.accountId, accountId), eq(folder.specialUse, specialUse)));
	return f ?? null;
}
