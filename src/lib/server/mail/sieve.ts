// Filters and vacation replies run on the mail server as a Sieve script,
// managed over ManageSieve (RFC 5804, port 4190). Postis writes one script
// named "postis" (formerly "postfack") and keeps the rules it was made from in a comment inside
// it, so the server stays the only place they are stored.
import net from 'node:net';
import tls from 'node:tls';
import type { MailAccount } from '../db/app/schema';
import { decrypt } from '../secret';
import * as v from 'valibot';
import { rulesSchema, type FilterRules } from '../../filters';

export const SCRIPT_NAME = 'postis';
/** name used before the app was renamed; read as a fallback, removed on save */
const OLD_SCRIPT_NAME = 'postfack';
const PORT = 4190;
const TIMEOUT = 15_000;

// ---------------------------------------------------------------------------
// ManageSieve client
// ---------------------------------------------------------------------------

type Token = string;
type Response = { status: 'OK' | 'NO' | 'BYE'; lines: Token[][]; message: string };

export class SieveError extends Error {}

class SieveClient {
	private socket: net.Socket | tls.TLSSocket;
	private buf = Buffer.alloc(0);
	private waiting: (() => void) | null = null;
	private failure: Error | null = null;

	private constructor(socket: net.Socket) {
		this.socket = socket;
		this.listen(socket);
	}

	static async connect(host: string) {
		const socket = net.connect({ host, port: PORT });
		socket.setTimeout(TIMEOUT, () => socket.destroy(new Error(`${host}:${PORT} did not answer`)));
		await new Promise<void>((resolve, reject) => {
			socket.once('connect', resolve);
			socket.once('error', reject);
		});
		return new SieveClient(socket);
	}

	private listen(socket: net.Socket | tls.TLSSocket) {
		socket.on('data', (d: Buffer) => {
			this.buf = Buffer.concat([this.buf, d]);
			this.waiting?.();
		});
		socket.on('error', (e: Error) => {
			this.failure = e;
			this.waiting?.();
		});
		socket.on('close', () => {
			this.failure ??= new Error('The server closed the connection');
			this.waiting?.();
		});
	}

	/** Reads one full response: data lines, then OK / NO / BYE. */
	async read(): Promise<Response> {
		while (true) {
			const parsed = parseResponse(this.buf);
			if (parsed) {
				this.buf = this.buf.subarray(parsed.length);
				return parsed.response;
			}
			if (this.failure) throw this.failure;
			await new Promise<void>((r) => (this.waiting = r));
			this.waiting = null;
		}
	}

	async command(line: string, literal?: string) {
		if (literal === undefined) {
			this.socket.write(`${line}\r\n`);
		} else {
			const data = Buffer.from(literal, 'utf8');
			this.socket.write(`${line} {${data.length}+}\r\n`);
			this.socket.write(data);
			this.socket.write('\r\n');
		}
		const res = await this.read();
		if (res.status !== 'OK') throw new SieveError(res.message || `${line.split(' ')[0]} failed`);
		return res;
	}

	async startTls(host: string) {
		await this.command('STARTTLS');
		const plain = this.socket;
		plain.removeAllListeners('data');
		plain.removeAllListeners('error');
		plain.removeAllListeners('close');
		const secure = tls.connect({ socket: plain, servername: host });
		await new Promise<void>((resolve, reject) => {
			secure.once('secureConnect', resolve);
			secure.once('error', reject);
		});
		this.socket = secure;
		this.buf = Buffer.alloc(0);
		this.listen(secure);
		// the server repeats its capabilities after TLS
		return capabilities(await this.read());
	}

	close() {
		if (!this.socket.destroyed) {
			this.socket.write('LOGOUT\r\n');
			this.socket.end();
			setTimeout(() => this.socket.destroy(), 1000).unref();
		}
	}
}

/** Returns null while the response is incomplete. */
function parseResponse(buf: Buffer): { response: Response; length: number } | null {
	const lines: Token[][] = [];
	let pos = 0;
	while (true) {
		const line: Token[] = [];
		while (true) {
			while (buf[pos] === 0x20) pos++;
			if (pos >= buf.length) return null;
			if (buf[pos] === 0x0d && buf[pos + 1] === 0x0a) {
				pos += 2;
				break;
			}
			if (buf[pos] === 0x0d) return null;
			if (buf[pos] === 0x22) {
				// "quoted" with \" and \\
				let i = pos + 1;
				while (i < buf.length && buf[i] !== 0x22) {
					if (buf[i] === 0x5c) i++;
					i++;
				}
				if (i >= buf.length) return null;
				line.push(
					buf
						.subarray(pos + 1, i)
						.toString('utf8')
						.replace(/\\(.)/g, '$1')
				);
				pos = i + 1;
			} else if (buf[pos] === 0x7b) {
				// {n}\r\n followed by n bytes
				const end = buf.indexOf('}\r\n', pos);
				if (end < 0) return null;
				const n = parseInt(
					buf
						.subarray(pos + 1, end)
						.toString()
						.replace('+', '')
				);
				const start = end + 3;
				if (buf.length < start + n) return null;
				line.push(buf.subarray(start, start + n).toString('utf8'));
				pos = start + n;
			} else {
				let i = pos;
				let depth = 0;
				while (i < buf.length) {
					const c = buf[i];
					if (c === 0x28) depth++;
					if (c === 0x29) depth--;
					if (depth <= 0 && (c === 0x20 || c === 0x0d)) break;
					i++;
				}
				if (i >= buf.length) return null;
				line.push(buf.subarray(pos, i).toString('utf8'));
				pos = i;
			}
		}
		const status = line[0]?.toUpperCase();
		if (status === 'OK' || status === 'NO' || status === 'BYE') {
			const message = line
				.slice(1)
				.filter((t) => !t.startsWith('('))
				.join(' ');
			return { response: { status, lines, message }, length: pos };
		}
		lines.push(line);
	}
}

function capabilities(res: Response) {
	const caps = new Map<string, string>();
	for (const [key, value] of res.lines) caps.set(key.toUpperCase(), value ?? '');
	return caps;
}

const quote = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

function connectionError(e: unknown, host: string) {
	if (e instanceof SieveError) return e;
	const err = e as { code?: string; message?: string };
	if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND' || err.code === 'EHOSTUNREACH')
		return new SieveError(
			`${host} does not offer filters (ManageSieve on port ${PORT}). Ask your mail provider to turn it on.`
		);
	return new SieveError(err.message ?? 'Could not reach the filter service');
}

/** Connects, logs in and runs `fn`. */
async function withSieve<T>(
	account: MailAccount,
	fn: (c: SieveClient, extensions: Set<string>) => Promise<T>
) {
	const host = account.imapHost;
	let client: SieveClient;
	try {
		client = await SieveClient.connect(host);
	} catch (e) {
		throw connectionError(e, host);
	}
	try {
		let caps = capabilities(await client.read());
		// never send the password unencrypted
		if (!caps.has('STARTTLS'))
			throw new SieveError(`${host} offers filters only without encryption`);
		caps = await client.startTls(host);

		const user = account.username;
		const auth = Buffer.from(`\0${user}\0${decrypt(account.passwordEnc)}`).toString('base64');
		try {
			await client.command(`AUTHENTICATE "PLAIN" ${quote(auth)}`);
		} catch (e) {
			throw new SieveError(
				`The filter service rejected the login${e instanceof Error && e.message ? `: ${e.message}` : ''}`
			);
		}
		const extensions = new Set((caps.get('SIEVE') ?? '').toLowerCase().split(/\s+/));
		return await fn(client, extensions);
	} catch (e) {
		throw connectionError(e, host);
	} finally {
		client.close();
	}
}

export type SieveState = {
	rules: FilterRules;
	/** another script that is active now and would be turned off by saving */
	otherActive: string | null;
	extensions: string[];
};

export async function readRules(account: MailAccount): Promise<SieveState> {
	return withSieve(account, async (c, extensions) => {
		const list = (await c.command('LISTSCRIPTS')).lines;
		const active = list.find((l) => l[1]?.toUpperCase() === 'ACTIVE')?.[0] ?? null;
		const names = list.map((l) => l[0]);
		const ours = [SCRIPT_NAME, OLD_SCRIPT_NAME].find((n) => names.includes(n));
		let rules: FilterRules = emptyRules();
		if (ours) {
			const script = (await c.command(`GETSCRIPT ${quote(ours)}`)).lines[0]?.[0] ?? '';
			rules = parseRules(script) ?? rules;
		}
		return {
			rules,
			otherActive: active && active !== SCRIPT_NAME && active !== OLD_SCRIPT_NAME ? active : null,
			extensions: [...extensions]
		};
	});
}

export async function writeRules(account: MailAccount, rules: FilterRules) {
	return withSieve(account, async (c, extensions) => {
		const script = generateScript(rules, extensions);
		await c.command(`PUTSCRIPT ${quote(SCRIPT_NAME)}`, script);
		await c.command(`SETACTIVE ${quote(SCRIPT_NAME)}`);
		const list = (await c.command('LISTSCRIPTS')).lines;
		if (list.some((l) => l[0] === OLD_SCRIPT_NAME))
			await c.command(`DELETESCRIPT ${quote(OLD_SCRIPT_NAME)}`);
	});
}

// ---------------------------------------------------------------------------
// Rules ⇄ Sieve
// ---------------------------------------------------------------------------

const MARKER = '# postis-rules: ';
const OLD_MARKER = '# postfack-rules: ';

export const emptyRules = (): FilterRules => ({
	vacation: {
		enabled: false,
		subject: '',
		body: '',
		days: 7,
		start: '',
		end: ''
	},
	filters: []
});

function parseRules(script: string): FilterRules | null {
	const lines = script.split(/\r?\n/);
	const line =
		lines.find((l) => l.startsWith(MARKER)) ??
		lines.find((l) => l.startsWith(OLD_MARKER))?.replace(OLD_MARKER, MARKER);
	if (!line) return null;
	try {
		const data: unknown = JSON.parse(
			Buffer.from(line.slice(MARKER.length), 'base64').toString('utf8')
		);
		const parsed = v.safeParse(rulesSchema, { ...emptyRules(), ...(data as object) });
		return parsed.success ? parsed.output : null;
	} catch {
		return null;
	}
}

const list = (values: string[]) =>
	values.length === 1 ? quote(values[0]) : `[${values.map(quote).join(', ')}]`;

/** The Sieve script for these rules. Features the server lacks are left out. */
export function generateScript(rules: FilterRules, extensions: Set<string>) {
	const need = new Set<string>();
	const body: string[] = [];

	const v = rules.vacation;
	if (v.enabled && extensions.has('vacation')) {
		need.add('vacation');
		const dates: string[] = [];
		if ((v.start || v.end) && extensions.has('date') && extensions.has('relational')) {
			need.add('date').add('relational');
			if (v.start) dates.push(`currentdate :value "ge" "date" ${quote(v.start)}`);
			if (v.end) dates.push(`currentdate :value "le" "date" ${quote(v.end)}`);
		}
		const action = [
			'vacation',
			`:days ${Math.max(1, Math.min(30, Math.round(v.days) || 7))}`,
			v.subject ? `:subject ${quote(v.subject)}` : '',
			quote(v.body || 'I am away and will read your message when I am back.')
		]
			.filter(Boolean)
			.join(' ');
		body.push(
			'# vacation reply',
			dates.length ? `if allof (${dates.join(', ')}) {\n  ${action};\n}` : `${action};`,
			''
		);
	}

	for (const f of rules.filters) {
		if (!f.enabled) continue;
		const tests = f.conditions
			.filter((c) => c.value.trim())
			.map((c) => {
				const match = c.op === 'is' ? ':is' : ':contains';
				const value = quote(c.value.trim());
				const test =
					c.field === 'subject'
						? `header ${match} "subject" ${value}`
						: c.field === 'from'
							? `address :all ${match} "from" ${value}`
							: c.field === 'to'
								? `address :all ${match} ["to", "cc"] ${value}`
								: `header ${match} "list-id" ${value}`;
				return c.op === 'not-contains' ? `not ${test}` : test;
			});
		if (!tests.length) continue;

		const actions: string[] = [];
		const a = f.actions;
		if (a.markRead && extensions.has('imap4flags')) {
			need.add('imap4flags');
			actions.push('addflag "\\\\Seen";');
		}
		if (a.star && extensions.has('imap4flags')) {
			need.add('imap4flags');
			actions.push('addflag "\\\\Flagged";');
		}
		if (a.forwardTo.trim()) actions.push(`redirect ${quote(a.forwardTo.trim())};`);
		if (a.delete) {
			actions.push('discard;');
		} else if (a.moveTo && extensions.has('fileinto')) {
			need.add('fileinto');
			actions.push(`fileinto ${quote(a.moveTo)};`);
		} else if (a.forwardTo.trim()) {
			// redirect alone cancels the delivery to Inbox
			actions.push('keep;');
		}
		if (f.stop) actions.push('stop;');
		if (!actions.length) continue;

		const combined =
			tests.length === 1
				? tests[0]
				: `${f.match === 'any' ? 'anyof' : 'allof'} (${tests.join(', ')})`;
		body.push(
			`# ${f.name.replace(/[\r\n]/g, ' ') || 'filter'}`,
			`if ${combined} {\n${actions.map((x) => `  ${x}`).join('\n')}\n}`,
			''
		);
	}

	const header = [
		'# Written by Postis. Changes made here by hand are lost on the next save.',
		MARKER + Buffer.from(JSON.stringify(rules)).toString('base64')
	];
	if (need.size) header.push(`require ${list([...need].sort())};`);
	return [...header, '', ...body].join('\r\n');
}
