import { ImapFlow } from 'imapflow';
import { decrypt } from '../secret';
import type { MailAccount } from '../db/app/schema';

export type ImapSettings = {
	host: string;
	port: number;
	tls: boolean;
	username: string;
	password: string;
};

/** `idleAfterMs`: start IDLE (server pushes changes) after this much quiet time. */
export function imapClient(s: ImapSettings, idleAfterMs?: number) {
	return new ImapFlow({
		host: s.host,
		port: s.port,
		secure: s.tls,
		auth: { user: s.username, pass: s.password },
		logger: false,
		...(idleAfterMs ? { autoIdleDelay: idleAfterMs } : {}),
		clientInfo: { name: 'Postis' },
		// fail fast instead of hanging on unreachable hosts
		connectionTimeout: 15_000,
		greetingTimeout: 15_000
	});
}

export function accountSettings(a: MailAccount): ImapSettings {
	return {
		host: a.imapHost,
		port: a.imapPort,
		tls: a.imapTls,
		username: a.username,
		password: decrypt(a.passwordEnc)
	};
}

/** Logs in once and logs out again. Returns an error message, or null when it works. */
export async function testLogin(s: ImapSettings): Promise<string | null> {
	const client = imapClient(s);
	try {
		await client.connect();
		await client.logout();
		return null;
	} catch (e) {
		client.close();
		const err = e as { authenticationFailed?: boolean; code?: string; message?: string };
		if (err.authenticationFailed) return 'Wrong username or password';
		if (err.code === 'ENOTFOUND') return `Server ${s.host} not found`;
		if (err.code === 'ECONNREFUSED') return `${s.host}:${s.port} refused the connection`;
		if (err.code === 'ETIMEDOUT' || err.code === 'CONNECT_TIMEOUT')
			return `${s.host}:${s.port} did not answer`;
		return err.message ?? 'Could not connect';
	}
}

/** Which folders the UI treats specially. */
export type Role = 'inbox' | 'sent' | 'drafts' | 'trash' | 'junk' | 'archive';

export function specialUseOf(path: string, specialUse: string | undefined): string | null {
	if (specialUse) return specialUse;
	return path.toUpperCase() === 'INBOX' ? '\\Inbox' : null;
}

export const ROLE_USE: Record<Role, string> = {
	inbox: '\\Inbox',
	sent: '\\Sent',
	drafts: '\\Drafts',
	trash: '\\Trash',
	junk: '\\Junk',
	archive: '\\Archive'
};
