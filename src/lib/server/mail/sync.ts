// Keeps the cache in step with each account's IMAP server.
//
// One long-lived connection per account: it syncs folders one at a time and
// otherwise sits in INBOX, where the server pushes new mail (IDLE). Other
// folders are checked with STATUS every few minutes. Opening messages,
// setting flags and moving use a separate connection (ops.ts), so they never
// wait for a long sync.
//
// Per folder: new messages by UID, flag changes via CONDSTORE (or a full
// compare without it), deletions by comparing UID lists. The first sync only
// takes the newest INITIAL_WINDOW messages; older ones come with backfill().
import { and, count, eq, gte, inArray, max, min, notInArray, sql } from 'drizzle-orm';
import type { FetchMessageObject, ImapFlow, MailboxObject, MessageStructureObject } from 'imapflow';
import { db } from '../db/app';
import { mailAccount } from '../db/app/schema';
import { cache } from '../db/cache';
import { folder, message, type Address, type Folder } from '../db/cache/schema';
import { emitChange } from './events';
import { accountSettings, imapClient, specialUseOf } from './imap';

const INITIAL_WINDOW = 500;
const BACKFILL_SIZE = 500;
const POLL_MS = 2 * 60 * 1000;
const RETRY_MIN = 5_000;
const RETRY_MAX = 5 * 60 * 1000;
const BATCH = 200;

export type SyncStatus =
	{ state: 'connecting' | 'syncing' | 'idle' | 'stopped' } | { state: 'error'; error: string };

type Job =
	| { kind: 'all' }
	| { kind: 'poll' }
	| { kind: 'folder'; path: string }
	| { kind: 'backfill'; path: string };
const jobKey = (j: Job) => ('path' in j ? `${j.kind}:${j.path}` : j.kind);

class AccountSync {
	status: SyncStatus = { state: 'connecting' };
	private stopped = false;
	private client: ImapFlow | null = null;
	private jobs = new Map<string, Job>();
	private wake: (() => void) | null = null;

	constructor(readonly accountId: string) {}

	start() {
		void this.loop();
	}

	stop() {
		this.stopped = true;
		this.client?.close();
		this.wake?.();
		this.setStatus({ state: 'stopped' });
	}

	request(job: Job) {
		this.jobs.set(jobKey(job), job);
		this.wake?.();
	}

	private setStatus(status: SyncStatus) {
		const changed = JSON.stringify(status) !== JSON.stringify(this.status);
		this.status = status;
		if (changed) emitChange({ type: 'account', accountId: this.accountId });
	}

	private async loop() {
		let delay = RETRY_MIN;
		while (!this.stopped) {
			const started = Date.now();
			try {
				await this.session();
			} catch (e) {
				if (this.stopped) break;
				const msg = (e as { authenticationFailed?: boolean }).authenticationFailed
					? 'Login failed, check the password'
					: e instanceof Error
						? e.message
						: String(e);
				console.warn(`[sync ${this.accountId}] ${msg}`);
				this.setStatus({ state: 'error', error: msg });
			}
			if (this.stopped) break;
			// a connection that lived a while resets the backoff
			if (Date.now() - started > RETRY_MAX) delay = RETRY_MIN;
			await new Promise((r) => setTimeout(r, delay));
			delay = Math.min(delay * 2, RETRY_MAX);
		}
	}

	private async session() {
		const [account] = await db.select().from(mailAccount).where(eq(mailAccount.id, this.accountId));
		if (!account) {
			this.stop();
			return;
		}

		this.setStatus({ state: 'connecting' });
		// IDLE soon after each sync, so changes are pushed right away (imapflow waits 15 s by default)
		const client = imapClient(accountSettings(account), 1000);
		this.client = client;
		const closed = new Promise<void>((r) => client.once('close', () => r()));
		client.on('error', (e: Error) => console.warn(`[sync ${this.accountId}] ${e.message}`));

		await client.connect();

		// pushed while INBOX is selected (and for whatever folder a sync has open)
		client.on('exists', (e) => this.request({ kind: 'folder', path: e.path }));
		client.on('expunge', (e) => this.request({ kind: 'folder', path: e.path }));
		client.on('flags', (e) => this.request({ kind: 'folder', path: e.path }));

		this.request({ kind: 'all' });
		const poll = setInterval(() => this.request({ kind: 'poll' }), POLL_MS);
		try {
			while (!this.stopped && client.usable) {
				if (this.jobs.size) {
					await this.work(client);
				} else {
					await Promise.race([closed, new Promise<void>((r) => (this.wake = r))]);
					this.wake = null;
				}
			}
		} finally {
			clearInterval(poll);
			this.client = null;
			client.close();
		}
		if (!this.stopped) throw new Error(client.byeReason ?? 'Connection to the server was lost');
	}

	private async work(client: ImapFlow) {
		this.setStatus({ state: 'syncing' });
		const jobs = [...this.jobs.values()];
		this.jobs.clear();

		const paths = new Set<string>();
		const backfills: string[] = [];
		for (const job of jobs) {
			if (job.kind === 'all') {
				for (const f of await syncFolderList(client, this.accountId)) paths.add(f);
			} else if (job.kind === 'poll') {
				await syncFolderList(client, this.accountId);
				for (const f of await changedFolders(client, this.accountId)) paths.add(f);
			} else if (job.kind === 'folder') {
				paths.add(job.path);
			} else {
				backfills.push(job.path);
			}
		}

		const folders = await cache
			.select()
			.from(folder)
			.where(and(eq(folder.accountId, this.accountId), eq(folder.selectable, true)));
		const byPath = new Map(folders.map((f) => [f.path, f]));

		for (const path of sortInboxFirst([...paths])) {
			const f = byPath.get(path);
			if (f) await syncFolder(client, f);
		}
		for (const path of backfills) {
			const f = byPath.get(path);
			if (f) await backfillFolder(client, f);
		}

		// back to INBOX, where the server pushes new mail
		const selected = client.mailbox;
		if (client.usable && (!selected || selected.path !== 'INBOX')) {
			await client.mailboxOpen('INBOX', { readOnly: true }).catch(() => {});
		}
		this.setStatus({ state: 'idle' });
	}
}

const sortInboxFirst = (paths: string[]) =>
	paths.sort((a, b) => Number(b === 'INBOX') - Number(a === 'INBOX'));

/** Mirrors the server's folder list. Returns the paths of all selectable folders. */
async function syncFolderList(client: ImapFlow, accountId: string) {
	const list = await client.list();
	const rows = list.map((l) => ({
		accountId,
		path: l.path,
		name: l.path === 'INBOX' ? 'Inbox' : l.name,
		parentPath: l.parentPath ?? '',
		delimiter: l.delimiter ?? '/',
		specialUse: specialUseOf(l.path, l.specialUse),
		subscribed: l.subscribed || l.path === 'INBOX',
		selectable: !l.flags.has('\\Noselect') && !l.flags.has('\\NonExistent')
	}));

	const before = await cache
		.select({ path: folder.path, name: folder.name, specialUse: folder.specialUse })
		.from(folder)
		.where(eq(folder.accountId, accountId));

	await cache.transaction(async (tx) => {
		for (const row of rows) {
			await tx
				.insert(folder)
				.values(row)
				.onConflictDoUpdate({
					target: [folder.accountId, folder.path],
					set: {
						name: row.name,
						parentPath: row.parentPath,
						delimiter: row.delimiter,
						specialUse: row.specialUse,
						subscribed: row.subscribed,
						selectable: row.selectable
					}
				});
		}
		const paths = rows.map((r) => r.path);
		await tx
			.delete(folder)
			.where(
				paths.length
					? and(eq(folder.accountId, accountId), notInArray(folder.path, paths))
					: eq(folder.accountId, accountId)
			);
	});

	const same =
		before.length === rows.length &&
		rows.every((r) =>
			before.some((b) => b.path === r.path && b.name === r.name && b.specialUse === r.specialUse)
		);
	if (!same) emitChange({ type: 'account', accountId });

	return rows.filter((r) => r.selectable).map((r) => r.path);
}

/** Folders whose STATUS differs from what the cache knows. */
async function changedFolders(client: ImapFlow, accountId: string) {
	const condstore = client.enabled.has('CONDSTORE');
	const folders = await cache
		.select()
		.from(folder)
		.where(and(eq(folder.accountId, accountId), eq(folder.selectable, true)));
	const changed: string[] = [];
	for (const f of folders) {
		const s = await client
			.status(f.path, { messages: true, uidNext: true, unseen: true, highestModseq: condstore })
			.catch(() => false as const);
		if (!s) continue;
		if (
			f.syncedAt === null ||
			s.messages !== f.total ||
			s.uidNext !== f.uidNext ||
			s.unseen !== f.unseen ||
			(condstore && s.highestModseq?.toString() !== f.highestModseq)
		) {
			changed.push(f.path);
		}
	}
	return changed;
}

async function syncFolder(client: ImapFlow, f: Folder) {
	const lock = await client.getMailboxLock(f.path, { readOnly: true });
	try {
		// Note: when the folder was already selected (INBOX while idling), uidNext
		// and highestModseq here can be stale. So new messages and flag changes are
		// always asked for, and the newest values are taken from what comes back.
		const mb = client.mailbox as MailboxObject;
		const uidValidity = mb.uidValidity.toString();
		let knownModseq = f.highestModseq;

		// UIDVALIDITY changed: all UIDs are meaningless now, start over
		if (f.uidValidity && f.uidValidity !== uidValidity) {
			await cache.delete(message).where(eq(message.folderId, f.id));
			knownModseq = null;
		}

		const local = async () => {
			const [r] = await cache
				.select({ maxUid: max(message.uid), minUid: min(message.uid), n: count() })
				.from(message)
				.where(eq(message.folderId, f.id));
			return r;
		};
		const { maxUid } = await local();

		// 1. new messages
		if (mb.exists > 0) {
			if (!maxUid) {
				const from = Math.max(1, mb.exists - INITIAL_WINDOW + 1);
				await fetchInto(client, f.id, `${from}:*`, false);
			} else {
				// "n:*" also returns the last message when nothing is new; the upsert ignores it
				await fetchInto(client, f.id, `${maxUid + 1}:*`, true);
			}
		}

		const { minUid, maxUid: newMaxUid } = await local();
		let modseq = mb.highestModseq ?? null;
		if (minUid) {
			// 2. flag changes on cached messages
			const condstore = client.enabled.has('CONDSTORE') && !mb.noModseq;
			if (!condstore || !knownModseq) {
				await updateFlags(client, f.id, `${minUid}:*`);
			} else {
				const known = BigInt(knownModseq);
				const seen = await updateFlags(client, f.id, `${minUid}:*`, known);
				for (const m of [known, seen]) {
					if (m !== null && (modseq === null || m > modseq)) modseq = m;
				}
			}

			// 3. deleted on the server
			const serverUids = new Set(
				(await client.search({ uid: `${minUid}:*` }, { uid: true })) || []
			);
			const localUids = await cache
				.select({ id: message.id, uid: message.uid })
				.from(message)
				.where(and(eq(message.folderId, f.id), gte(message.uid, minUid)));
			const gone = localUids.filter((m) => !serverUids.has(m.uid)).map((m) => m.id);
			for (let i = 0; i < gone.length; i += 500) {
				await cache.delete(message).where(inArray(message.id, gone.slice(i, i + 500)));
			}
		}

		const unseen = mb.exists
			? ((await client.search({ seen: false }, { uid: true })) || []).length
			: 0;
		await cache
			.update(folder)
			.set({
				uidValidity,
				uidNext: Math.max(mb.uidNext, (newMaxUid ?? 0) + 1),
				highestModseq: modseq?.toString() ?? null,
				total: mb.exists,
				unseen,
				syncedAt: new Date()
			})
			.where(eq(folder.id, f.id));
	} finally {
		lock.release();
	}
	emitChange({ type: 'folder', accountId: f.accountId, folderId: f.id });
}

/**
 * Fetches the next BACKFILL_SIZE messages that are on the server but not in
 * the cache, newest first. Usually the ones older than the oldest cached one,
 * but this also fills gaps left by search results (see searchFolder).
 */
async function backfillFolder(client: ImapFlow, f: Folder) {
	const lock = await client.getMailboxLock(f.path, { readOnly: true });
	try {
		const uids = (await client.search({ all: true }, { uid: true })) || [];
		const cached = new Set(
			(
				await cache.select({ uid: message.uid }).from(message).where(eq(message.folderId, f.id))
			).map((m) => m.uid)
		);
		const missing = uids.filter((u) => !cached.has(u)).slice(-BACKFILL_SIZE);
		if (missing.length) await fetchInto(client, f.id, missing.join(','), true);
	} finally {
		lock.release();
	}
	emitChange({ type: 'folder', accountId: f.accountId, folderId: f.id });
}

/** Fetches headers and flags of `range` in the selected folder into the cache. */
export async function fetchInto(client: ImapFlow, folderId: number, range: string, uid: boolean) {
	let rows: (typeof message.$inferInsert)[] = [];
	const flush = async () => {
		if (!rows.length) return;
		await joinParentThreads(folderId, rows);
		await cache
			.insert(message)
			.values(rows)
			.onConflictDoUpdate({
				target: [message.folderId, message.uid],
				set: {
					seen: sql`excluded.seen`,
					flagged: sql`excluded.flagged`,
					answered: sql`excluded.answered`,
					draft: sql`excluded.draft`
				}
			});
		rows = [];
	};
	const query = {
		uid: true,
		flags: true,
		envelope: true,
		internalDate: true,
		size: true,
		bodyStructure: true,
		headers: ['references']
	};
	for await (const m of client.fetch(range, query, { uid })) {
		rows.push(toRow(folderId, m));
		if (rows.length >= BATCH) await flush();
	}
	await flush();
}

async function updateFlags(
	client: ImapFlow,
	folderId: number,
	range: string,
	changedSince?: bigint
) {
	const local = new Map(
		(
			await cache
				.select({
					uid: message.uid,
					seen: message.seen,
					flagged: message.flagged,
					answered: message.answered,
					draft: message.draft
				})
				.from(message)
				.where(eq(message.folderId, folderId))
		).map((m) => [m.uid, m])
	);
	const changes: { uid: number; flags: ReturnType<typeof flagsOf> }[] = [];
	let highest: bigint | null = null;
	for await (const m of client.fetch(
		range,
		{ uid: true, flags: true },
		{ uid: true, changedSince }
	)) {
		if (m.modseq !== undefined && (highest === null || m.modseq > highest)) highest = m.modseq;
		const known = local.get(m.uid);
		if (!known) continue;
		const flags = flagsOf(m.flags);
		if (
			known.seen !== flags.seen ||
			known.flagged !== flags.flagged ||
			known.answered !== flags.answered ||
			known.draft !== flags.draft
		) {
			changes.push({ uid: m.uid, flags });
		}
	}
	if (!changes.length) return highest;
	await cache.transaction(async (tx) => {
		for (const c of changes) {
			await tx
				.update(message)
				.set(c.flags)
				.where(and(eq(message.folderId, folderId), eq(message.uid, c.uid)));
		}
	});
	return highest;
}

/** The Message-IDs in a header value, like "<a@b> <c@d>". */
const messageIds = (value: string | null | undefined) => value?.match(/<[^<>\s]+>/g) ?? [];

/**
 * A conversation is named after its first message: References lists the whole
 * chain from the start, so its first entry is the root.
 */
function threadKeyOf(
	messageId: string | null,
	inReplyTo: string | null,
	references: string | null
) {
	return messageIds(references)[0] ?? messageIds(inReplyTo)[0] ?? messageId ?? null;
}

/**
 * Replies without References (some clients only set In-Reply-To) join their
 * parent's conversation when the parent is in the cache.
 */
async function joinParentThreads(folderId: number, rows: (typeof message.$inferInsert)[]) {
	const orphans = rows.filter((r) => !r.references && r.inReplyTo && r.threadKey);
	if (!orphans.length) return;
	const [f] = await cache
		.select({ accountId: folder.accountId })
		.from(folder)
		.where(eq(folder.id, folderId));
	if (!f) return;
	const parents = await cache
		.select({ messageId: message.messageId, threadKey: message.threadKey })
		.from(message)
		.innerJoin(folder, eq(folder.id, message.folderId))
		.where(
			and(
				eq(folder.accountId, f.accountId),
				inArray(
					message.messageId,
					orphans.map((r) => r.threadKey!)
				)
			)
		);
	const byId = new Map(parents.map((p) => [p.messageId, p.threadKey]));
	for (const r of orphans) r.threadKey = byId.get(r.threadKey!) ?? r.threadKey;
}

const flagsOf = (flags: Set<string> | undefined) => ({
	seen: !!flags?.has('\\Seen'),
	flagged: !!flags?.has('\\Flagged'),
	answered: !!flags?.has('\\Answered'),
	draft: !!flags?.has('\\Draft')
});

const addresses = (list: { name?: string; address?: string }[] | undefined): Address[] =>
	(list ?? []).map((a) => ({ name: a.name ?? '', address: a.address ?? '' }));

function headerValue(headers: Buffer | undefined, name: string) {
	if (!headers) return null;
	// unfold continuation lines, then find "Name: value"
	const text = headers.toString('utf8').replace(/\r?\n[ \t]+/g, ' ');
	const match = text.match(new RegExp(`^${name}:\\s*(.*)$`, 'im'));
	return match?.[1].trim() || null;
}

function hasAttachments(node: MessageStructureObject | undefined): boolean {
	if (!node) return false;
	if (node.childNodes?.length) return node.childNodes.some(hasAttachments);
	if (node.disposition === 'attachment') return true;
	const [type] = node.type.split('/');
	// inline images with a Content-ID belong to the HTML body
	return (
		!['text', 'multipart', 'message'].includes(type) && !node.id && node.disposition !== 'inline'
	);
}

function validDate(...dates: (Date | string | undefined)[]) {
	for (const d of dates) {
		if (!d) continue;
		const date = new Date(d);
		if (!isNaN(date.getTime())) return date;
	}
	return new Date(0);
}

function toRow(folderId: number, m: FetchMessageObject): typeof message.$inferInsert {
	const env = m.envelope ?? {};
	const messageId = env.messageId ?? null;
	const inReplyTo = env.inReplyTo ?? null;
	const references = headerValue(m.headers, 'references');
	return {
		folderId,
		uid: m.uid,
		messageId,
		inReplyTo,
		references,
		threadKey: threadKeyOf(messageId, inReplyTo, references),
		subject: env.subject ?? '',
		from: addresses(env.from),
		to: addresses(env.to),
		cc: addresses(env.cc),
		date: validDate(env.date, m.internalDate),
		size: m.size ?? 0,
		...flagsOf(m.flags),
		hasAttachments: hasAttachments(m.bodyStructure)
	};
}

// ---------------------------------------------------------------------------
// One AccountSync per mail account. Kept on globalThis so dev reloads of this
// module don't start a second connection per account.
// ---------------------------------------------------------------------------

const KEY = Symbol.for('postis.syncs');
const g = globalThis as unknown as Record<symbol, Map<string, AccountSync>>;
const syncs = (g[KEY] ??= new Map());

export function startSync(accountId: string) {
	if (syncs.has(accountId)) return;
	const s = new AccountSync(accountId);
	syncs.set(accountId, s);
	s.start();
}

export function stopSync(accountId: string) {
	syncs.get(accountId)?.stop();
	syncs.delete(accountId);
}

export async function startAllSyncs() {
	for (const { id } of await db.select({ id: mailAccount.id }).from(mailAccount)) startSync(id);
}

export function syncStatus(accountId: string): SyncStatus {
	return syncs.get(accountId)?.status ?? { state: 'stopped' };
}

/** Ask for a sync of these folders soon (after a change made by Postis itself). */
export function requestSync(accountId: string, ...paths: string[]) {
	for (const path of paths) syncs.get(accountId)?.request({ kind: 'folder', path });
}

export function requestBackfill(accountId: string, path: string) {
	syncs.get(accountId)?.request({ kind: 'backfill', path });
}
