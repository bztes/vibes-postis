import * as v from 'valibot';
import { error } from '@sveltejs/kit';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { command, query } from '$app/server';
import { db } from '#lib/server/db/app/index.js';
import { mailAccount, mailIdentity, type MailAccount } from '#lib/server/db/app/schema.js';
import { cache } from '#lib/server/db/cache/index.js';
import { folder, message, type Address } from '#lib/server/db/cache/schema.js';
import { requireUserOr401 } from '#lib/server/auth.js';
import { ownedAccount, ownedMessage } from '#lib/server/mail/access.js';
import { discardDraft, saveDraft, sendMessage, type Sender } from '#lib/server/mail/compose.js';
import { messageSource } from '#lib/server/mail/ops.js';
import { parseAttachment, parseMessage } from '#lib/server/mail/parse.js';
import { quoteMarkdown, textToMarkdown } from '#lib/server/mail/markdown.js';
import { deleteUploads, saveUpload, type UploadInfo } from '#lib/server/uploads.js';
import { outgoingSchema } from '#lib/schemas.js';

const id = v.pipe(v.number(), v.integer());

const composeSchema = v.variant('mode', [
	v.object({
		mode: v.literal('new'),
		accountId: v.optional(v.string()),
		to: v.optional(v.pipe(v.string(), v.maxLength(2000)))
	}),
	v.object({ mode: v.picklist(['reply', 'replyAll', 'forward', 'draft']), id })
]);

/** An address you can send from: an account's own (identityId null) or an alias. */
export type SenderOption = { accountId: string; identityId: string | null } & Sender;

export type ComposeStart = {
	senders: SenderOption[];
	accountId: string;
	identityId: string | null;
	/** set when continuing a draft */
	messageId: string | null;
	to: Address[];
	cc: Address[];
	bcc: Address[];
	subject: string;
	/** Markdown */
	body: string;
	inReplyTo: string | null;
	references: string | null;
	forwardOf: string | null;
	attachments: UploadInfo[];
};

const sameAddress = (a: Address, b: Address) => a.address.toLowerCase() === b.address.toLowerCase();
const without = (list: Address[], remove: Address[]) =>
	list.filter(
		(a, i) =>
			!remove.some((r) => sameAddress(a, r)) && list.findIndex((b) => sameAddress(a, b)) === i
	);
const prefixed = (prefix: string, subject: string) =>
	new RegExp(`^${prefix}:`, 'i').test(subject.trim()) ? subject : `${prefix}: ${subject}`;
const formatAddress = (a: Address) => (a.name ? `${a.name} <${a.address}>` : a.address);

/** `mailto:`-style "Ann <ann@x.org>, bob@y.org" */
function parseAddressList(s: string): Address[] {
	return s
		.split(/[,;]/)
		.map((part) => {
			const m = part.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
			return m ? { name: m[1].trim(), address: m[2].trim() } : { name: '', address: part.trim() };
		})
		.filter((a) => /^[^@\s]+@[^@\s]+$/.test(a.address));
}

/** Copies a message's attachments into the upload store, for forwards and drafts. */
async function copyAttachments(userId: string, raw: Buffer, indexes: number[]) {
	const out: UploadInfo[] = [];
	for (const i of indexes) {
		const a = await parseAttachment(raw, i);
		if (a)
			out.push(
				await saveUpload(userId, { name: a.filename, type: a.mimeType, content: a.content })
			);
	}
	return out;
}

/** What a new message starts with: empty, a reply, a forward, or a saved draft. */
export const composeStart = query(composeSchema, async (input): Promise<ComposeStart> => {
	const me = requireUserOr401();
	const accounts = await db
		.select({ id: mailAccount.id, name: mailAccount.name, email: mailAccount.email })
		.from(mailAccount)
		.where(eq(mailAccount.userId, me.id))
		.orderBy(asc(mailAccount.sortOrder), asc(mailAccount.createdAt));
	if (!accounts.length) error(400, 'Add a mail account first');
	const identities = await db
		.select()
		.from(mailIdentity)
		.where(
			inArray(
				mailIdentity.accountId,
				accounts.map((a) => a.id)
			)
		)
		.orderBy(asc(mailIdentity.createdAt));
	const senders: SenderOption[] = accounts.flatMap((a) => [
		{ accountId: a.id, identityId: null, name: a.name, email: a.email },
		...identities
			.filter((i) => i.accountId === a.id)
			.map((i) => ({ accountId: a.id, identityId: i.id, name: i.name || a.name, email: i.email }))
	]);

	const empty: ComposeStart = {
		senders,
		accountId: accounts[0].id,
		identityId: null,
		messageId: null,
		to: [],
		cc: [],
		bcc: [],
		subject: '',
		body: '',
		inReplyTo: null,
		references: null,
		forwardOf: null,
		attachments: []
	};

	if (input.mode === 'new') {
		const accountId = accounts.find((a) => a.id === input.accountId)?.id ?? accounts[0].id;
		return { ...empty, accountId, to: input.to ? parseAddressList(input.to) : [] };
	}

	const { message: m, folder: f, account } = await ownedMessage(me.id, input.id);
	const raw = await messageSource(account, f, m);
	const p = await parseMessage(raw, () => '');
	const base = { ...empty, accountId: account.id };
	const myAddresses = senders.filter((s) => s.accountId === account.id);
	const mine = (a: Address) =>
		myAddresses.some((s) => sameAddress(a, { name: '', address: s.email }));
	/** the first of my addresses among these, to send from it again */
	const identityIn = (list: Address[]) =>
		myAddresses.find((s) => list.some((a) => sameAddress(a, { name: '', address: s.email })))
			?.identityId ?? null;

	if (input.mode === 'draft') {
		return {
			...base,
			identityId: identityIn(p.from),
			messageId: p.messageId ?? m.messageId,
			to: p.to,
			cc: p.cc,
			bcc: p.bcc,
			subject: p.subject,
			// written elsewhere (or edited there): its plain text, shown as written
			body: p.markdown ?? textToMarkdown(p.text),
			inReplyTo: p.inReplyTo,
			references: p.references,
			forwardOf: p.forwardOf,
			attachments: await copyAttachments(
				me.id,
				raw,
				p.attachments.map((a) => a.index)
			)
		};
	}

	const sender = p.from[0];
	const fromMe = !!sender && mine(sender);
	// answer from the address the message was sent to (or from, if I sent it)
	const identityId = identityIn(fromMe ? p.from : [...p.to, ...p.cc]);
	const intro = `On ${p.dateHeader ?? m.date.toUTCString()}, ${sender ? formatAddress(sender) : 'someone'} wrote:`;

	if (input.mode === 'forward') {
		const header = [
			'---------- Forwarded message ----------',
			`From: ${p.from.map(formatAddress).join(', ')}`,
			`Date: ${p.dateHeader ?? m.date.toUTCString()}`,
			`Subject: ${p.subject}`,
			`To: ${p.to.map(formatAddress).join(', ')}`,
			...(p.cc.length ? [`Cc: ${p.cc.map(formatAddress).join(', ')}`] : [])
		].join('\n');
		return {
			...base,
			identityId,
			subject: prefixed('Fwd', p.subject),
			body: `${textToMarkdown(header)}\n\n${textToMarkdown(p.text)}`,
			forwardOf: p.messageId,
			attachments: await copyAttachments(
				me.id,
				raw,
				p.attachments.map((a) => a.index)
			)
		};
	}

	// reply: to whoever sent it, or to the original recipients if that was me
	const to = fromMe ? p.to : p.replyTo.length ? p.replyTo : p.from;
	const cc =
		input.mode === 'replyAll'
			? without([...(fromMe ? [] : p.to), ...p.cc], to).filter((a) => !mine(a))
			: [];
	return {
		...base,
		identityId,
		to: without(to, []),
		cc,
		subject: prefixed('Re', p.subject),
		body: `${textToMarkdown(intro)}\n\n${quoteMarkdown(p.text)}`,
		inReplyTo: p.messageId,
		references: [p.references, p.messageId].filter(Boolean).join(' ') || null
	};
});

async function prepare(userId: string, input: v.InferOutput<typeof outgoingSchema>) {
	const account = await ownedAccount(userId, input.accountId);
	let from: Sender = { name: account.name, email: account.email };
	if (input.identityId) {
		const [identity] = await db
			.select()
			.from(mailIdentity)
			.where(and(eq(mailIdentity.id, input.identityId), eq(mailIdentity.accountId, account.id)));
		if (!identity) error(400, 'This sender address no longer exists. Pick another one.');
		from = { name: identity.name || account.name, email: identity.email };
	}
	return { account, outgoing: { ...input, from } };
}

/** Removes a draft left behind in another account when the sender was changed. */
async function leaveOldAccount(
	userId: string,
	account: MailAccount,
	savedIn: string | null,
	messageId: string
) {
	if (!savedIn || savedIn === account.id) return;
	await discardDraft(await ownedAccount(userId, savedIn), messageId);
}

export const saveDraftCommand = command(outgoingSchema, async (input) => {
	const me = requireUserOr401();
	const { account, outgoing } = await prepare(me.id, input);
	await saveDraft(account, me.id, outgoing);
	await leaveOldAccount(me.id, account, input.savedIn, input.messageId);
	return { savedIn: account.id };
});

export const sendCommand = command(outgoingSchema, async (input) => {
	const me = requireUserOr401();
	const { account, outgoing } = await prepare(me.id, input);
	await sendMessage(account, me.id, outgoing);
	await leaveOldAccount(me.id, account, input.savedIn, input.messageId).catch(() => {});
	await deleteUploads(me.id, input.attachments);
});

export const discardCommand = command(
	v.object({
		accountId: v.nullable(v.string()),
		messageId: outgoingSchema.entries.messageId,
		attachments: outgoingSchema.entries.attachments
	}),
	async ({ accountId, messageId, attachments }) => {
		const me = requireUserOr401();
		if (accountId) await discardDraft(await ownedAccount(me.id, accountId), messageId);
		await deleteUploads(me.id, attachments);
	}
);

/** People you have mail from or to, for completing addresses. */
export const contacts = query(v.pipe(v.string(), v.trim(), v.maxLength(200)), async (q) => {
	const me = requireUserOr401();
	if (q.length < 2) return [];
	const accountIds = (
		await db.select({ id: mailAccount.id }).from(mailAccount).where(eq(mailAccount.userId, me.id))
	).map((a) => a.id);
	if (!accountIds.length) return [];
	const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
	const rows = await cache.all<{ name: string; address: string; n: number }>(sql`
		SELECT json_extract(a.value, '$.name') AS name, lower(json_extract(a.value, '$.address')) AS address,
			COUNT(*) AS n
		FROM ${message} m
		JOIN ${folder} f ON f.id = m.folder_id
		JOIN json_each(m."from") a
		WHERE f.account_id IN ${accountIds}
			AND (json_extract(a.value, '$.address') LIKE ${like} ESCAPE '\\'
				OR json_extract(a.value, '$.name') LIKE ${like} ESCAPE '\\')
		GROUP BY address
		UNION ALL
		SELECT json_extract(a.value, '$.name'), lower(json_extract(a.value, '$.address')), COUNT(*) * 3
		FROM ${message} m
		JOIN ${folder} f ON f.id = m.folder_id
		JOIN json_each(m."to") a
		WHERE f.account_id IN ${accountIds} AND f.special_use = '\\Sent'
			AND (json_extract(a.value, '$.address') LIKE ${like} ESCAPE '\\'
				OR json_extract(a.value, '$.name') LIKE ${like} ESCAPE '\\')
		GROUP BY 2
	`);
	// people you wrote to rank higher than people who wrote to you
	const best = new Map<string, { name: string; address: string; n: number }>();
	for (const r of rows) {
		if (!r.address) continue;
		const prev = best.get(r.address);
		best.set(r.address, {
			name: prev?.name || r.name || '',
			address: r.address,
			n: (prev?.n ?? 0) + r.n
		});
	}
	return [...best.values()]
		.sort((a, b) => b.n - a.n)
		.slice(0, 8)
		.map(({ name, address }) => ({ name, address }));
});
