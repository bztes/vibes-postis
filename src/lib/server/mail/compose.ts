// Writing mail: builds the MIME message (plain text, Markdown and HTML, all
// from the Markdown that was written), sends it over SMTP, keeps a copy in
// Sent and saves drafts to the Drafts folder. A message keeps one Message-ID
// from its first draft to sending, so each draft save replaces the last one.
import { error } from '@sveltejs/kit';
import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer';
import type { MailAccount } from '../db/app/schema';
import type { Address } from '../db/cache/schema';
import { readUpload, MAX_UPLOAD_BYTES } from '../uploads';
import { decrypt } from '../secret';
import { folderByUse } from './access';
import { appendMessage, deleteByMessageId, flagByMessageId } from './ops';
import { markdownToHtml, markdownToText } from './markdown';

/** Who a message is from: the account's own address or one of its identities. */
export type Sender = { name: string; email: string };

export type Outgoing = {
	from: Sender;
	/** `<random@domain>`, chosen when writing starts */
	messageId: string;
	to: Address[];
	cc: Address[];
	bcc: Address[];
	subject: string;
	/** Markdown */
	body: string;
	inReplyTo: string | null;
	references: string | null;
	/** Message-ID of the message being forwarded */
	forwardOf: string | null;
	/** upload ids, see server/uploads.ts */
	attachments: string[];
};

const MAX_TOTAL = MAX_UPLOAD_BYTES;

async function build(
	account: MailAccount,
	userId: string,
	m: Outgoing,
	opts: { date: Date; keepBcc: boolean; draft: boolean }
) {
	const files = [];
	let total = 0;
	for (const id of m.attachments) {
		const file = await readUpload(userId, id);
		if (!file) error(400, 'An attachment is no longer available. Remove it and add it again.');
		total += file.size;
		files.push({ filename: file.name, contentType: file.type, content: file.content });
	}
	if (total > MAX_TOTAL) error(400, 'Attachments are larger than 25 MB in total');

	const headers: Record<string, string> = {};
	if (opts.draft && m.forwardOf) headers['X-Postis-Forward'] = m.forwardOf;

	const node = new MailComposer({
		from: { name: m.from.name, address: m.from.email },
		to: m.to,
		cc: m.cc,
		bcc: m.bcc,
		subject: m.subject,
		// simplest first: mail apps show the last part they understand
		text: markdownToText(m.body),
		alternatives: [
			{ contentType: 'text/markdown; charset=utf-8; variant=GFM', content: m.body },
			{ contentType: 'text/html; charset=utf-8', content: markdownToHtml(m.body) }
		],
		messageId: m.messageId,
		inReplyTo: m.inReplyTo ?? undefined,
		references: m.references ?? undefined,
		date: opts.date,
		attachments: files,
		headers
	}).compile();
	node.keepBcc = opts.keepBcc;
	return node.build();
}

/** Replaces the draft with this Message-ID (if any) with a new version. */
export async function saveDraft(account: MailAccount, userId: string, m: Outgoing) {
	const drafts = await folderByUse(account.id, '\\Drafts');
	if (!drafts) error(400, 'This account has no Drafts folder');
	const raw = await build(account, userId, m, { date: new Date(), keepBcc: true, draft: true });
	// append first: if that fails, the previous version is still there. The new
	// copy has the highest UID, so everything older with this Message-ID goes.
	await appendMessage(account, drafts, raw, ['\\Draft', '\\Seen']);
	await deleteByMessageId(account, drafts, m.messageId, { keepNewest: true });
}

export async function discardDraft(account: MailAccount, messageId: string) {
	const drafts = await folderByUse(account.id, '\\Drafts');
	if (drafts) await deleteByMessageId(account, drafts, messageId);
}

function transport(account: MailAccount) {
	return nodemailer.createTransport({
		host: account.smtpHost,
		port: account.smtpPort,
		secure: account.smtpTls,
		requireTLS: !account.smtpTls && account.smtpPort !== 25,
		auth: { user: account.username, pass: decrypt(account.passwordEnc) },
		connectionTimeout: 15_000,
		greetingTimeout: 15_000,
		socketTimeout: 60_000
	});
}

/** A readable message for a nodemailer error. */
export function smtpError(e: unknown): string {
	// connection errors to several addresses come as an AggregateError without a message
	if (e instanceof AggregateError && !e.message && e.errors.length) return smtpError(e.errors[0]);
	const err = e as { code?: string; responseCode?: number; response?: string; message?: string };
	if (err.code === 'EAUTH') return 'The mail server rejected the login for sending';
	if (err.code === 'ECONNECTION' || err.code === 'ETIMEDOUT' || err.code === 'ESOCKET')
		return `Could not reach the outgoing mail server (${err.message})`;
	if (err.responseCode && err.response) return `The mail server refused: ${err.response}`;
	return err.message ?? 'Sending failed';
}

/**
 * Sends the message, keeps a copy in Sent, removes its draft and marks the
 * original as answered or forwarded.
 */
export async function sendMessage(account: MailAccount, userId: string, m: Outgoing) {
	const recipients = [...m.to, ...m.cc, ...m.bcc].map((a) => a.address);
	if (!recipients.length) error(400, 'Add at least one recipient');

	const date = new Date();
	const wire = await build(account, userId, m, { date, keepBcc: false, draft: false });
	const smtp = transport(account);
	try {
		await smtp.sendMail({ envelope: { from: m.from.email, to: recipients }, raw: wire });
	} catch (e) {
		error(502, smtpError(e));
	} finally {
		smtp.close();
	}

	// the message is out: from here on, problems are logged, not shown as a failed send
	const after = async (what: string, fn: () => Promise<unknown>) => {
		try {
			await fn();
		} catch (e) {
			console.warn(`[send ${account.id}] ${what}: ${e instanceof Error ? e.message : String(e)}`);
		}
	};
	const sent = await folderByUse(account.id, '\\Sent');
	if (sent) {
		await after('saving to Sent', async () => {
			const copy = await build(account, userId, m, { date, keepBcc: true, draft: false });
			await appendMessage(account, sent, copy, ['\\Seen']);
		});
	}
	await after('removing the draft', () => discardDraft(account, m.messageId));
	if (m.inReplyTo) {
		const id = m.inReplyTo;
		await after('marking as answered', () => flagByMessageId(account, id, '\\Answered'));
	}
	if (m.forwardOf) {
		const id = m.forwardOf;
		await after('marking as forwarded', () => flagByMessageId(account, id, '$Forwarded'));
	}
}
