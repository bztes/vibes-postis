import * as v from 'valibot';
import { error } from '@sveltejs/kit';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { command, query } from '$app/server';
import { db } from '#lib/server/db/app/index.js';
import { mailAccount, type MailAccount } from '#lib/server/db/app/schema.js';
import { cache } from '#lib/server/db/cache/index.js';
import { folder, message, type Address, type Folder } from '#lib/server/db/cache/schema.js';
import { requireUserOr401 } from '#lib/server/auth.js';
import { folderByUse, ownedFolder, ownedMessage } from '#lib/server/mail/access.js';
import { watch } from '#lib/server/mail/events.js';
import { ROLE_USE, type Role } from '#lib/server/mail/imap.js';
import { folderModel } from '#lib/server/mail/model.js';
import {
	messageSource,
	modelOf,
	moveMessages,
	searchFolder,
	setFlags as setFlagsOnServer,
	type SearchCriteria
} from '#lib/server/mail/ops.js';
import { parseMessage } from '#lib/server/mail/parse.js';
import { requestBackfill, syncStatus } from '#lib/server/mail/sync.js';
import { ids } from '#lib/schemas.js';

const SPECIAL_ORDER = ['\\Inbox', '\\Drafts', '\\Sent', '\\Archive', '\\Junk', '\\Trash'];

export type FolderItem = {
	id: number;
	name: string;
	path: string;
	depth: number;
	specialUse: string | null;
	unseen: number;
	total: number;
};

/** Special folders first, then the rest as a tree in name order. */
function orderFolders(folders: Folder[]): FolderItem[] {
	const visible = folders.filter((f) => f.selectable && (f.subscribed || f.specialUse));
	const special = SPECIAL_ORDER.flatMap((use) =>
		visible.filter((f) => f.specialUse === use).slice(0, 1)
	);
	const rest = visible
		.filter((f) => !special.includes(f))
		.sort((a, b) => a.path.localeCompare(b.path, undefined, { sensitivity: 'base' }));
	// Count only ancestors that are shown, so a child of a hidden parent (Gmail's
	// unselectable `[Gmail]`) isn't indented under whatever folder precedes it.
	const paths = new Set(visible.map((f) => f.path));
	const depthOf = (f: Folder) => {
		const parts = f.path.split(f.delimiter);
		let depth = 0;
		for (let i = 1; i < parts.length; i++)
			if (paths.has(parts.slice(0, i).join(f.delimiter))) depth++;
		return depth;
	};
	const item = (f: Folder, depth: number): FolderItem => ({
		id: f.id,
		name: f.name,
		path: f.path,
		depth,
		specialUse: f.specialUse,
		unseen: f.unseen,
		total: f.total
	});
	return [...special.map((f) => item(f, 0)), ...rest.map((f) => item(f, depthOf(f)))];
}

/** Accounts with their folders and unread counts; updates live. */
export const sidebar = query.live(async function* () {
	const me = requireUserOr401();
	let accountIds = new Set<string>();
	for await (const _ of watch(
		(e) => accountIds.has(e.accountId) || (e.type === 'account' && e.userId === me.id)
	)) {
		const accounts = await db
			.select({ id: mailAccount.id, name: mailAccount.name, email: mailAccount.email })
			.from(mailAccount)
			.where(eq(mailAccount.userId, me.id))
			.orderBy(asc(mailAccount.sortOrder), asc(mailAccount.createdAt));
		accountIds = new Set(accounts.map((a) => a.id));
		const folders = accounts.length
			? await cache
					.select()
					.from(folder)
					.where(inArray(folder.accountId, [...accountIds]))
			: [];
		yield accounts.map((a) => ({
			...a,
			status: syncStatus(a.id),
			folders: orderFolders(folders.filter((f) => f.accountId === a.id))
		}));
	}
});

export type MessageItem = {
	/** the newest message of the conversation (in this folder) */
	id: number;
	folderId: number;
	/** every message of the conversation in this folder, for actions on all of them */
	ids: number[];
	subject: string;
	from: Address[];
	to: Address[];
	date: Date;
	seen: boolean;
	flagged: boolean;
	answered: boolean;
	hasAttachments: boolean;
};

type RawItem = {
	id: number;
	folder_id: number;
	tkey: string;
	subject: string;
	from: string;
	to: string;
	date: number;
	seen: number;
	flagged: number;
	answered: number;
	has_attachments: number;
};

const toItem = (r: RawItem, ids: number[]): MessageItem => ({
	id: r.id,
	folderId: r.folder_id,
	ids,
	subject: r.subject,
	from: JSON.parse(r.from) as Address[],
	to: JSON.parse(r.to) as Address[],
	date: new Date(r.date),
	seen: !!r.seen,
	flagged: !!r.flagged,
	answered: !!r.answered,
	hasAttachments: !!r.has_attachments
});

/**
 * The newest `limit` conversations of a folder: one row per conversation,
 * unread/starred when any of its messages is. Drafts are never grouped.
 */
async function conversations(folderId: number, limit: number, grouped: boolean) {
	const key = grouped ? sql`coalesce(thread_key, 'id:' || id)` : sql`'id:' || id`;
	const rows = await cache.all<RawItem>(sql`
		SELECT id, folder_id, tkey, subject, "from", "to", date, seen, flagged, answered, has_attachments
		FROM (
			SELECT id, folder_id, uid, ${key} AS tkey, subject, "from", "to", date, answered,
				ROW_NUMBER() OVER (PARTITION BY ${key} ORDER BY date DESC, uid DESC) AS rn,
				MIN(seen) OVER (PARTITION BY ${key}) AS seen,
				MAX(flagged) OVER (PARTITION BY ${key}) AS flagged,
				MAX(has_attachments) OVER (PARTITION BY ${key}) AS has_attachments
			FROM message WHERE folder_id = ${folderId}
		)
		WHERE rn = 1
		ORDER BY date DESC, uid DESC
		LIMIT ${limit + 1}
	`);
	const keys = rows.filter((r) => !r.tkey.startsWith('id:')).map((r) => r.tkey);
	const members = keys.length
		? await cache
				.select({ id: message.id, key: message.threadKey })
				.from(message)
				.where(and(eq(message.folderId, folderId), inArray(message.threadKey, keys)))
		: [];
	const byKey = new Map<string, number[]>();
	for (const m of members) byKey.set(m.key!, [...(byKey.get(m.key!) ?? []), m.id]);
	return {
		items: rows.slice(0, limit).map((r) => toItem(r, byKey.get(r.tkey) ?? [r.id])),
		more: rows.length > limit
	};
}

/** Newest conversations of a folder; updates live. Raise `limit` to page further back. */
export const messages = query.live(
	v.object({
		folderId: v.pipe(v.number(), v.integer()),
		limit: v.pipe(v.number(), v.integer(), v.maxValue(5000))
	}),
	async function* ({ folderId, limit }) {
		const me = requireUserOr401();
		const { account } = await ownedFolder(me.id, folderId);
		for await (const _ of watch(
			(e) =>
				(e.type === 'folder' && e.folderId === folderId) ||
				(e.type === 'account' && e.accountId === account.id)
		)) {
			const [f] = await cache.select().from(folder).where(eq(folder.id, folderId));
			if (!f) error(404, 'Folder not found');
			const { items, more } = await conversations(folderId, limit, f.specialUse !== '\\Drafts');
			const [{ cached }] = await cache
				.select({ cached: count() })
				.from(message)
				.where(eq(message.folderId, folderId));
			yield {
				folder: {
					id: f.id,
					accountId: f.accountId,
					accountEmail: account.email,
					name: f.name,
					specialUse: f.specialUse,
					total: f.total,
					unseen: f.unseen,
					synced: f.syncedAt !== null
				},
				messages: items,
				/** more in the cache, or on the server and not fetched yet */
				hasMore: more || cached < f.total
			};
		}
	}
);

/** Fetch older messages from the server when the list reaches the end of the cache. */
export const loadOlder = command(v.pipe(v.number(), v.integer()), async (folderId) => {
	const me = requireUserOr401();
	const { folder: f, account } = await ownedFolder(me.id, folderId);
	requestBackfill(account.id, f.path);
});

/**
 * `from:ann to:bob subject:"q3 plan" is:unread is:starred`, everything else is
 * searched in the whole message (headers and text).
 */
function parseSearch(q: string): SearchCriteria {
	const criteria: SearchCriteria = {};
	const words: string[] = [];
	for (const [, key, quoted, bare] of q.matchAll(/(?:(\w+):)?(?:"([^"]*)"|(\S+))/g)) {
		const value = quoted ?? bare;
		const k = key?.toLowerCase();
		if (k === 'from' || k === 'to' || k === 'subject') criteria[k] = value;
		else if (k === 'is' && value === 'unread') criteria.unread = true;
		else if (k === 'is' && (value === 'starred' || value === 'flagged')) criteria.starred = true;
		else words.push(key ? `${key}:${value}` : value);
	}
	if (words.length) criteria.text = words.join(' ');
	return criteria;
}

const SEARCH_LIMIT = 300;

/**
 * Searches on the server (so older mail is found too), then shows the results
 * from the cache, live. `all`: every folder of every account instead of one.
 */
export const search = query.live(
	v.object({
		q: v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(500)),
		folderId: v.pipe(v.number(), v.integer()),
		all: v.boolean()
	}),
	async function* ({ q, folderId, all }) {
		const me = requireUserOr401();
		const { folder: current, account } = await ownedFolder(me.id, folderId);
		const criteria = parseSearch(q);

		let scope: { folder: Folder; account: MailAccount }[] = [{ folder: current, account }];
		if (all) {
			const accounts = await db.select().from(mailAccount).where(eq(mailAccount.userId, me.id));
			const folders = await cache
				.select()
				.from(folder)
				.where(
					and(
						inArray(
							folder.accountId,
							accounts.map((a) => a.id)
						),
						eq(folder.selectable, true)
					)
				);
			scope = [];
			for (const a of accounts) {
				const model = await modelOf(a).catch(() => folderModel);
				const mine = model.searchScope(folders.filter((f) => f.accountId === a.id));
				scope.push(...mine.map((f) => ({ folder: f, account: a })));
			}
		}

		const found: number[] = [];
		const failed: string[] = [];
		for (const s of scope) {
			try {
				found.push(...(await searchFolder(s.account, s.folder, criteria, SEARCH_LIMIT)));
			} catch (e) {
				failed.push(
					`${s.folder.name}: ${(e as { body?: { message?: string } }).body?.message ?? (e instanceof Error ? e.message : String(e))}`
				);
			}
		}
		const accountIds = new Set(scope.map((s) => s.account.id));

		for await (const _ of watch((e) => accountIds.has(e.accountId))) {
			const rows = found.length
				? await cache
						.select()
						.from(message)
						.where(inArray(message.id, found))
						.orderBy(desc(message.date), desc(message.uid))
						.limit(SEARCH_LIMIT)
				: [];
			yield {
				messages: rows.map((m): MessageItem => ({
					id: m.id,
					folderId: m.folderId,
					ids: [m.id],
					subject: m.subject,
					from: m.from,
					to: m.to,
					date: m.date,
					seen: m.seen,
					flagged: m.flagged,
					answered: m.answered,
					hasAttachments: m.hasAttachments
				})),
				failed
			};
		}
	}
);

export type ThreadMessage = {
	id: number;
	folderId: number;
	folderName: string;
	specialUse: string | null;
	subject: string;
	from: Address[];
	to: Address[];
	cc: Address[];
	date: Date;
	seen: boolean;
	flagged: boolean;
	answered: boolean;
	draft: boolean;
};

/**
 * The conversation a message belongs to, oldest first, from all folders of
 * its account (so your replies in Sent show up too). Trash and Junk only count
 * when the message itself is there. Updates live.
 */
export const thread = query.live(v.pipe(v.number(), v.integer()), async function* (id) {
	const me = requireUserOr401();
	const { message: start, folder: home, account } = await ownedMessage(me.id, id);
	const hidden = ['\\Trash', '\\Junk'].filter((u) => u !== home.specialUse);

	for await (const _ of watch((e) => e.accountId === account.id)) {
		const rows = await cache
			.select({ m: message, f: folder })
			.from(message)
			.innerJoin(folder, eq(folder.id, message.folderId))
			.where(
				and(
					eq(folder.accountId, account.id),
					start.threadKey ? eq(message.threadKey, start.threadKey) : eq(message.id, start.id)
				)
			)
			.orderBy(asc(message.date), asc(message.uid));

		// the same message can be in several folders (Inbox and an All Mail folder):
		// show it once, preferably from the folder being looked at
		const seen = new Map<string, ThreadMessage>();
		const out: ThreadMessage[] = [];
		for (const { m, f } of rows) {
			if (f.specialUse && hidden.includes(f.specialUse) && m.id !== start.id) continue;
			const item: ThreadMessage = {
				id: m.id,
				folderId: f.id,
				folderName: f.name,
				specialUse: f.specialUse,
				subject: m.subject,
				from: m.from,
				to: m.to,
				cc: m.cc,
				date: m.date,
				seen: m.seen,
				flagged: m.flagged,
				answered: m.answered,
				draft: m.draft
			};
			const key = m.messageId ?? `id:${m.id}`;
			const earlier = seen.get(key);
			if (earlier) {
				if (f.id === home.id && earlier.folderId !== home.id) out[out.indexOf(earlier)] = item;
				else continue;
			} else {
				out.push(item);
			}
			seen.set(key, item);
		}
		yield out;
	}
});

/** A message ready to show: headers, HTML (unsanitized, see MailFrame) and attachments. */
export const getMessage = query(v.pipe(v.number(), v.integer()), async (id) => {
	const me = requireUserOr401();
	const { message: m, folder: f, account } = await ownedMessage(me.id, id);
	const raw = await messageSource(account, f, m);
	const parsed = await parseMessage(raw, (i) => `/attachments/${m.id}/${i}`);
	return {
		id: m.id,
		folderId: f.id,
		specialUse: f.specialUse,
		subject: parsed.subject || m.subject,
		from: parsed.from,
		to: parsed.to,
		cc: parsed.cc,
		replyTo: parsed.replyTo,
		date: parsed.date ?? m.date,
		html: parsed.html,
		attachments: parsed.attachments,
		seen: m.seen,
		flagged: m.flagged
	};
});

/** Groups message ids by their folder, checking that each belongs to the user. */
async function byFolder(userId: string, messageIds: number[]) {
	const rows = await cache
		.select({ id: message.id, folderId: message.folderId })
		.from(message)
		.where(inArray(message.id, messageIds));
	const groups = new Map<number, number[]>();
	for (const r of rows) {
		let g = groups.get(r.folderId);
		if (!g) groups.set(r.folderId, (g = []));
		g.push(r.id);
	}
	return Promise.all(
		[...groups].map(async ([folderId, ids]) => ({ ...(await ownedFolder(userId, folderId)), ids }))
	);
}

export const setFlags = command(
	v.object({ ids, seen: v.optional(v.boolean()), flagged: v.optional(v.boolean()) }),
	async ({ ids, seen, flagged }) => {
		const me = requireUserOr401();
		for (const g of await byFolder(me.id, ids)) {
			await setFlagsOnServer(g.account, g.folder, g.ids, { seen, flagged });
		}
	}
);

/** Where a message can be moved: a role, or a folder's id. */
const moveTarget = v.union([
	v.picklist(['inbox', 'archive', 'trash', 'junk']),
	v.pipe(v.number(), v.integer())
]);
export type MoveTarget = v.InferInput<typeof moveTarget>;

export const moveTo = command(
	v.object({
		ids,
		to: moveTarget
	}),
	async ({ ids, to }) => {
		const me = requireUserOr401();
		const fixed = typeof to === 'number' ? (await ownedFolder(me.id, to)).folder : null;
		/** the target folder per account, looked up once */
		const targets = new Map<string, Folder>();
		for (const { folder: f, account, ids: group } of await byFolder(me.id, ids)) {
			let target: Folder | null = fixed ?? targets.get(account.id) ?? null;
			if (fixed) {
				if (fixed.accountId !== account.id)
					error(400, 'Moving between accounts is not supported yet');
			} else if (!target) {
				const uses =
					to === 'archive' ? (await modelOf(account)).archiveUses : [ROLE_USE[to as Role]];
				for (const use of uses) target ??= await folderByUse(account.id, use);
				if (!target) error(400, `This account has no ${to} folder`);
				targets.set(account.id, target);
			}
			// "delete" in Trash means delete for good
			if (to === 'trash' && f.specialUse === '\\Trash') target = null;
			if (target?.id === f.id) continue;
			await moveMessages(account, f, group, target);
		}
	}
);
