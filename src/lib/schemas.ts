// Shared validation schemas (used by remote functions and for client-side preflight).
import * as v from 'valibot';

const text = () => v.pipe(v.string(), v.trim());

export const id = v.pipe(v.number(), v.integer());

/** What a mailbox page lists: a folder, or the search of one account. */
export const view = v.union([
	v.object({ folder: id }),
	v.object({ account: v.pipe(v.string(), v.nonEmpty()) })
]);
export type View = v.InferOutput<typeof view>;

export const email = v.pipe(
	text(),
	v.toLowerCase(),
	v.rfcEmail('Enter a valid email address'),
	v.maxLength(254, 'Too long')
);

/** A Postis user's name; may be empty. */
export const name = v.optional(v.pipe(text(), v.maxLength(64, 'At most 64 characters')), '');

export const hostName = v.pipe(
	text(),
	v.toLowerCase(),
	v.regex(/^[a-z0-9.-]+$/, 'Enter a host name like mail.example.com')
);
export const portNumber = v.pipe(
	v.number('Enter a port'),
	v.integer(),
	v.minValue(1),
	v.maxValue(65535)
);
const host = v.union([v.literal(''), hostName]);
const port = v.optional(portNumber);

export const addAccountSchema = v.object({
	email,
	name: v.optional(text(), ''),
	_password: v.pipe(v.string(), v.nonEmpty('Enter the mailbox password')),
	/** empty = detect (mail.<domain>, imap.<domain>, <domain>) */
	imapHost: v.optional(host, ''),
	imapPort: port,
	smtpHost: v.optional(host, ''),
	smtpPort: port,
	/** empty = the email address */
	username: v.optional(text(), '')
});

export const addIdentitySchema = v.object({
	accountId: v.string(),
	email,
	/** empty = the account's name */
	name: v.optional(v.pipe(text(), v.maxLength(200)), '')
});

export const ids = v.pipe(v.array(id), v.minLength(1), v.maxLength(1000));

export const addressSchema = v.object({
	name: v.pipe(v.string(), v.trim(), v.maxLength(200)),
	address: v.pipe(text(), v.email('Not a valid email address'), v.maxLength(320))
});
const addresses = v.pipe(v.array(addressSchema), v.maxLength(500));
const messageIdHeader = v.pipe(v.string(), v.regex(/^<[^<>\s]+>$/), v.maxLength(500));

/** A message being written, as drafts and sending take it. */
export const outgoingSchema = v.object({
	accountId: v.string(),
	/** null = the account's own address */
	identityId: v.nullable(v.string()),
	/** the account a draft of it was saved in before, when the sender was changed */
	savedIn: v.nullable(v.string()),
	messageId: messageIdHeader,
	to: addresses,
	cc: addresses,
	bcc: addresses,
	subject: v.pipe(v.string(), v.maxLength(1000)),
	body: v.pipe(v.string(), v.maxLength(1_000_000)),
	inReplyTo: v.nullable(messageIdHeader),
	references: v.nullable(v.pipe(v.string(), v.maxLength(10_000))),
	forwardOf: v.nullable(messageIdHeader),
	attachments: v.pipe(v.array(v.pipe(v.string(), v.uuid())), v.maxLength(100))
});
export type OutgoingInput = v.InferInput<typeof outgoingSchema>;
