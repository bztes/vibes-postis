// A second IMAP connection per account for things the user waits on:
// opening a message, setting flags, moving. Opened on demand, closed after
// a minute without use.
import { and, eq, inArray, ne } from 'drizzle-orm';
import type { ImapFlow, SearchObject } from 'imapflow';
import { error } from '@sveltejs/kit';
import { getBlob, putBlob } from '../blobs';
import { cache } from '../db/cache';
import { folder, message, type Folder, type Message } from '../db/cache/schema';
import type { MailAccount } from '../db/app/schema';
import { emitChange } from './events';
import { accountSettings, imapClient } from './imap';
import { mailboxModel } from './model';
import { fetchInto, requestSync } from './sync';

const IDLE_CLOSE_MS = 60_000;

type Entry = { client: Promise<ImapFlow>; timer?: NodeJS.Timeout };
const KEY = Symbol.for('postis.ops');
const g = globalThis as unknown as Record<symbol, Map<string, Entry>>;
const pool = (g[KEY] ??= new Map());

async function connect(account: MailAccount) {
	const client = imapClient(accountSettings(account));
	client.on('error', (e: Error) => console.warn(`[ops ${account.id}] ${e.message}`));
	client.on('close', () => pool.delete(account.id));
	await client.connect();
	return client;
}

async function opsClient(account: MailAccount) {
	let entry = pool.get(account.id);
	if (entry) {
		const client = await entry.client.catch(() => null);
		if (!client?.usable) {
			pool.delete(account.id);
			entry = undefined;
		}
	}
	if (!entry) {
		entry = { client: connect(account) };
		pool.set(account.id, entry);
		entry.client.catch(() => pool.delete(account.id));
	}
	clearTimeout(entry.timer);
	const e = entry;
	e.timer = setTimeout(() => {
		pool.delete(account.id);
		e.client.then((c) => c.logout()).catch(() => {});
	}, IDLE_CLOSE_MS);
	return entry.client;
}

export function closeOps(accountId: string) {
	const e = pool.get(accountId);
	pool.delete(accountId);
	if (e) {
		clearTimeout(e.timer);
		e.client.then((c) => c.close()).catch(() => {});
	}
}

async function connected(account: MailAccount) {
	try {
		return await opsClient(account);
	} catch (e) {
		const err = e as { authenticationFailed?: boolean; message?: string };
		error(
			502,
			err.authenticationFailed ? 'Mail server rejected the login' : `Mail server: ${err.message}`
		);
	}
}

async function inFolder<T>(account: MailAccount, path: string, fn: (c: ImapFlow) => Promise<T>) {
	const client = await connected(account);
	const lock = await client.getMailboxLock(path);
	try {
		return await fn(client);
	} finally {
		lock.release();
	}
}

/** The full message, from the blob cache or downloaded from the server. */
export async function messageSource(account: MailAccount, f: Folder, m: Message) {
	const cached = await getBlob(m.blob);
	if (cached) return cached;
	const source = await inFolder(account, f.path, async (c) => {
		const res = await c.fetchOne(String(m.uid), { source: true }, { uid: true });
		return res ? res.source : undefined;
	});
	if (!source) {
		// gone on the server: let the sync remove it
		requestSync(account.id, f.path);
		error(404, 'This message no longer exists on the server');
	}
	const hash = await putBlob(source);
	await cache.update(message).set({ blob: hash }).where(eq(message.id, m.id));
	return source;
}

export type FlagChange = { seen?: boolean; flagged?: boolean; answered?: boolean };

export async function setFlags(account: MailAccount, f: Folder, ids: number[], change: FlagChange) {
	const rows = await cache
		.select({ uid: message.uid, messageId: message.messageId })
		.from(message)
		.where(and(eq(message.folderId, f.id), inArray(message.id, ids)));
	if (!rows.length) return;
	const range = rows.map((r) => r.uid).join(',');

	const model = await inFolder(account, f.path, async (c) => {
		for (const [key, flag] of [
			['seen', '\\Seen'],
			['flagged', '\\Flagged'],
			['answered', '\\Answered']
		] as const) {
			const value = change[key];
			if (value === true) await c.messageFlagsAdd(range, [flag], { uid: true });
			if (value === false) await c.messageFlagsRemove(range, [flag], { uid: true });
		}
		return mailboxModel(c.capabilities);
	});

	if (model.sharedFlags) {
		const messageIds = rows.flatMap((r) => (r.messageId ? [r.messageId] : []));
		if (messageIds.length) await setFlagsOnCopies(account, f, messageIds, change);
	}

	// show it right away; the sync confirms counts a moment later
	await cache
		.update(message)
		.set(change)
		.where(and(eq(message.folderId, f.id), inArray(message.id, ids)));
	if (change.seen !== undefined) {
		const delta = rows.length * (change.seen ? -1 : 1);
		const unseen = Math.max(0, f.unseen + delta);
		await cache.update(folder).set({ unseen }).where(eq(folder.id, f.id));
	}
	emitChange({ type: 'folder', accountId: account.id, folderId: f.id });
	requestSync(account.id, f.path);
}

/** Updates the cached copies of these messages in the account's other folders. */
async function setFlagsOnCopies(
	account: MailAccount,
	f: Folder,
	messageIds: string[],
	change: FlagChange
) {
	const copies = await cache
		.select({ id: message.id, seen: message.seen, folder })
		.from(message)
		.innerJoin(folder, eq(folder.id, message.folderId))
		.where(
			and(
				eq(folder.accountId, account.id),
				ne(folder.id, f.id),
				inArray(message.messageId, messageIds)
			)
		);
	if (!copies.length) return;

	await cache
		.update(message)
		.set(change)
		.where(
			inArray(
				message.id,
				copies.map((c) => c.id)
			)
		);
	const folders = new Map(copies.map((c) => [c.folder.id, c.folder]));
	for (const other of folders.values()) {
		if (change.seen !== undefined) {
			const changed = copies.filter((c) => c.folder.id === other.id && c.seen !== change.seen);
			const delta = changed.length * (change.seen ? -1 : 1);
			const unseen = Math.max(0, other.unseen + delta);
			if (delta) await cache.update(folder).set({ unseen }).where(eq(folder.id, other.id));
		}
		emitChange({ type: 'folder', accountId: account.id, folderId: other.id });
	}
	requestSync(account.id, ...[...folders.values()].map((x) => x.path));
}

/** How the account's server stores messages (see model.ts). */
export async function modelOf(account: MailAccount) {
	return mailboxModel((await connected(account)).capabilities);
}

/**
 * Move to another folder, or delete for good when `target` is null. Where the
 * model says so (a label server's All Mail), only copies.
 */
export async function moveMessages(
	account: MailAccount,
	f: Folder,
	ids: number[],
	target: Folder | null
) {
	const rows = await cache
		.select({ id: message.id, uid: message.uid })
		.from(message)
		.where(and(eq(message.folderId, f.id), inArray(message.id, ids)));
	if (!rows.length) return;
	const range = rows.map((r) => r.uid).join(',');

	const copyOnly = await inFolder(account, f.path, async (c) => {
		const copyOnly = target !== null && mailboxModel(c.capabilities).copyOnly(f, target);
		if (copyOnly) await c.messageCopy(range, target.path, { uid: true });
		else if (target) await c.messageMove(range, target.path, { uid: true });
		else await c.messageDelete(range, { uid: true });
		return copyOnly;
	});

	if (!copyOnly) {
		await cache.delete(message).where(
			inArray(
				message.id,
				rows.map((r) => r.id)
			)
		);
	}
	emitChange({ type: 'folder', accountId: account.id, folderId: f.id });
	requestSync(account.id, f.path, ...(target ? [target.path] : []));
}

/** Puts a finished message into a folder (Sent, Drafts). */
export async function appendMessage(account: MailAccount, f: Folder, raw: Buffer, flags: string[]) {
	const client = await connected(account);
	await client.append(f.path, raw, flags);
	requestSync(account.id, f.path);
}

/**
 * Deletes every copy of a message (by its Message-ID header) from a folder.
 * Used for drafts: with `keepNewest`, a new version replaces the ones before.
 */
export async function deleteByMessageId(
	account: MailAccount,
	f: Folder,
	messageId: string,
	{ keepNewest = false } = {}
) {
	const deleted = await inFolder(account, f.path, async (c) => {
		const found = (await c.search({ header: { 'message-id': messageId } }, { uid: true })) || [];
		const newest = Math.max(...found);
		const uids = keepNewest ? found.filter((u) => u !== newest) : found;
		if (uids.length) await c.messageDelete(uids.join(','), { uid: true });
		return uids;
	});
	if (deleted.length) {
		await cache
			.delete(message)
			.where(and(eq(message.folderId, f.id), inArray(message.uid, deleted)));
		emitChange({ type: 'folder', accountId: account.id, folderId: f.id });
	}
	requestSync(account.id, f.path);
}

/** Sets a flag on every cached copy of a message, e.g. \Answered after replying. */
export async function flagByMessageId(account: MailAccount, messageId: string, flag: string) {
	const rows = await cache
		.select({ id: message.id, uid: message.uid, folder })
		.from(message)
		.innerJoin(folder, eq(folder.id, message.folderId))
		.where(and(eq(folder.accountId, account.id), eq(message.messageId, messageId)));
	for (const r of rows) {
		await inFolder(account, r.folder.path, (c) =>
			c.messageFlagsAdd(String(r.uid), [flag], { uid: true })
		);
		if (flag === '\\Answered') {
			await cache.update(message).set({ answered: true }).where(eq(message.id, r.id));
		}
		emitChange({ type: 'folder', accountId: account.id, folderId: r.folder.id });
	}
}

export type SearchCriteria = {
	text?: string;
	from?: string;
	to?: string;
	subject?: string;
	unread?: boolean;
	starred?: boolean;
};

/**
 * Searches one folder on the server (so the whole folder, not only what is
 * cached). Results that are not in the cache yet are fetched into it. Returns
 * the cache ids of the newest `limit` results.
 */
export async function searchFolder(
	account: MailAccount,
	f: Folder,
	criteria: SearchCriteria,
	limit: number
) {
	const uids = await inFolder(account, f.path, async (c) => {
		const query: SearchObject = {};
		if (criteria.text) query.text = criteria.text;
		if (criteria.from) query.from = criteria.from;
		if (criteria.to) query.or = [{ to: criteria.to }, { cc: criteria.to }];
		if (criteria.subject) query.subject = criteria.subject;
		if (criteria.unread) query.seen = false;
		if (criteria.starred) query.flagged = true;
		if (!Object.keys(query).length) query.all = true;
		const found = ((await c.search(query, { uid: true })) || []).slice(-limit);
		if (!found.length) return found;

		const cached = new Set(
			(
				await cache
					.select({ uid: message.uid })
					.from(message)
					.where(and(eq(message.folderId, f.id), inArray(message.uid, found)))
			).map((m) => m.uid)
		);
		const missing = found.filter((u) => !cached.has(u));
		if (missing.length) await fetchInto(c, f.id, missing.join(','), true);
		return found;
	});
	if (!uids.length) return [];
	const rows = await cache
		.select({ id: message.id })
		.from(message)
		.where(and(eq(message.folderId, f.id), inArray(message.uid, uids)));
	return rows.map((r) => r.id);
}
