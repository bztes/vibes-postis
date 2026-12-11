# Postis

A self-hosted webmail client for any IMAP server, including [Kurir](../2611_vibes-kurir).

## How it works

```
browser ── remote functions (query.live streams updates) ──▶ SvelteKit server
                                                              ├─ sync: 1 IMAP connection per account, IDLE on INBOX
                                                              ├─ ops: on-demand connection (open, flag, move)
                                                              └─ cache ◀── written by sync
IMAP server (source of truth) ◀───────────────────────────────┘
```

Mail stays on the IMAP server. Postis keeps two kinds of data:

| What        | Where                  | Back up? | Contents                                                                               |
| ----------- | ---------------------- | -------- | -------------------------------------------------------------------------------------- |
| `DATA_DIR`  | `data/app.db` (SQLite) | **yes**  | Postis logins, sessions, mail accounts (passwords AES-GCM encrypted with `APP_SECRET`) |
| `CACHE_DIR` | `cache/index.db`       | no       | folders, message headers, flags, sync state                                            |
| `CACHE_DIR` | `cache/blobs/`         | no       | full messages by sha256, size-limited (`BLOB_CACHE_MB`)                                |

The cache can be deleted at any time; it is rebuilt from IMAP. When the cache schema changes it is thrown away automatically on the next start. Anything that exists only in Postis belongs in `app.db`.

Sync per folder: the newest 500 messages first, older ones when you scroll; new messages by UID, flag changes via CONDSTORE, deletions by comparing UIDs. INBOX changes are pushed (IDLE), other folders are checked every 2 minutes and after every change made in Postis.

Writing: plain-text messages with attachments, sent over SMTP. Postis puts a copy in Sent, marks the original as answered or forwarded, and saves drafts to the Drafts folder while you type (one Message-ID per message, so each save replaces the last). Attachments are uploaded to `CACHE_DIR/uploads` and deleted after a week.

Sender addresses: each account sends from its own address by default. Aliases of the same mailbox can be added under Settings → Sender addresses (`mail_identity` in `app.db`) and picked under "From". Replies and forwards use the address the original was sent to. The SMTP server has to allow the login to send from them; Postis does not check that in advance.

Conversations: messages are grouped by the first Message-ID in References (or their parent's conversation). The reader shows the whole conversation from all folders of the account, including your replies in Sent.

Search runs on the IMAP server (`SEARCH`), in one folder or all of them, so it finds mail that is not cached yet; hits are fetched into the cache. `from:`, `to:`, `subject:`, `is:unread` and `is:starred` narrow it down.

Filters and vacation replies run on the mail server as Sieve, managed over ManageSieve (RFC 5804) on port 4190 of the IMAP host, with STARTTLS. Postis writes and activates one script named `postis` (an older `postfack` script is read and replaced on the next save) and keeps its rules inside it as a comment, so nothing about them is stored in Postis. Saving turns off any other active script (the settings page says so first).

Security: email HTML is sanitized (DOMPurify) and shown in a sandboxed iframe without scripts; a CSP blocks remote images until you click "Show images". Attachments are served sandboxed; anything that is not an image, PDF, text or media file is download-only.

## Development

```sh
pnpm install
cp .env.example .env   # set APP_SECRET: openssl rand -hex 32
pnpm dev
```

Attachments are uploaded in one request each; in production set `BODY_SIZE_LIMIT=30M` (the Docker image does) or adapter-node rejects anything over 512 KB.

The first visit asks you to create a Postis login, then add a mail account under Settings. Server names are detected (`mail.<domain>`, `imap.<domain>`, `<domain>`) or can be entered under "Server settings".

A local IMAP server with a self-signed certificate (Kurir's dev stack, or `docker run -e USER_PASSWORD=secret -p 31993:31993 dovecot/dovecot:2.4.5`) needs `NODE_TLS_REJECT_UNAUTHORIZED=0 pnpm dev`. Never use that in production.

```sh
pnpm check               # types
pnpm lint
pnpm db:generate         # after changing src/lib/server/db/app/schema.ts
pnpm db:cache:generate   # after changing src/lib/server/db/cache/schema.ts (recreates the cache)
```

## Code map

- [src/lib/server/db/app/](src/lib/server/db/app/): important data (migrations in `drizzle/app`)
- [src/lib/server/db/cache/](src/lib/server/db/cache/): the mail cache (migrations in `drizzle/cache`)
- [src/lib/server/mail/sync.ts](src/lib/server/mail/sync.ts): the sync engine
- [src/lib/server/mail/ops.ts](src/lib/server/mail/ops.ts): open, flag, move, append, server search
- [src/lib/server/mail/compose.ts](src/lib/server/mail/compose.ts): building, sending and drafts
- [src/lib/server/mail/sieve.ts](src/lib/server/mail/sieve.ts): ManageSieve client and the rules → Sieve generator
- [src/lib/remote/](src/lib/remote/): remote functions; `mail.remote.ts` has the live queries
- [src/lib/components/mail/](src/lib/components/mail/): sidebar, list, conversation reader, composer, sandboxed HTML frame
- [src/lib/components/ui/](src/lib/components/ui/): UI kit shared with Kurir (tailwind-variants)

## Not yet

HTML compose, moving between accounts, a ManageSieve host/port other than `<imap host>:4190`, allowing self-signed certificates per account.
