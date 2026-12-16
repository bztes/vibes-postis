// Admin only: the mail server for Postis's own emails (sign-in links, confirmation codes).
import * as v from 'valibot';
import { error } from '@sveltejs/kit';
import { command, query } from '$app/server';
import { requireAdmin } from '#lib/server/auth.js';
import { smtpError } from '#lib/server/mail/compose.js';
import { smtpTransport } from '#lib/server/notify.js';
import { encrypt } from '#lib/server/secret.js';
import { getSetting, setSetting, type SmtpSettings } from '#lib/server/settings.js';
import { hostName, portNumber } from '#lib/schemas.js';

const MASK = '••••••••';

/** The password never leaves the server: a placeholder stands in for it. */
export const getSmtp = query(async () => {
	requireAdmin();
	const smtp = await getSetting('smtp');
	if (!smtp) return null;
	const { passwordEnc, ...rest } = smtp;
	return { ...rest, username: rest.username ?? '', password: passwordEnc ? MASK : '' };
});

const smtpSchema = v.object({
	host: hostName,
	port: portNumber,
	secure: v.boolean(),
	username: v.optional(v.pipe(v.string(), v.trim())),
	password: v.optional(v.string()),
	from: v.pipe(v.string(), v.trim(), v.nonEmpty('Enter the sender address'))
});
type SmtpInput = v.InferOutput<typeof smtpSchema>;

/** Encrypts a new password; keeps the stored one when the placeholder is sent back. */
async function toSettings({ password, ...rest }: SmtpInput): Promise<SmtpSettings> {
	const passwordEnc =
		password === MASK
			? (await getSetting('smtp'))?.passwordEnc
			: password
				? encrypt(password)
				: undefined;
	return { ...rest, username: rest.username || undefined, passwordEnc };
}

/** `null` removes the mail server: links and codes go to the log again. */
export const saveSmtp = command(v.nullable(smtpSchema), async (input) => {
	requireAdmin();
	await setSetting('smtp', input && (await toSettings(input)));
	void getSmtp().refresh();
});

/** Connects and logs in, without sending anything. */
export const verifySmtp = command(smtpSchema, async (input) => {
	requireAdmin();
	const transport = smtpTransport(await toSettings(input));
	try {
		await transport.verify();
	} catch (e) {
		error(400, smtpError(e));
	} finally {
		transport.close();
	}
});
