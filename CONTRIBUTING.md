# Contributing

## Development

```sh
corepack enable
pnpm install
cp .env.example .env     # set APP_SECRET: openssl rand -hex 32, remove ORIGIN for pnpm dev
pnpm dev                 # http://localhost:5173, data in ./data, cache in ./cache; sign-in links in the log
```

```sh
pnpm check               # types
pnpm lint                # prettier + eslint
pnpm test                # unit tests
pnpm db:generate         # after changing src/lib/server/db/app/schema.ts
pnpm db:cache:generate   # after changing src/lib/server/db/cache/schema.ts (recreates the cache)
docker build -t vibes-postis .
```

A local IMAP server with a self-signed certificate (Kurir's dev stack, or `docker run -e USER_PASSWORD=secret -p 31993:31993 dovecot/dovecot:2.4.5`) needs `NODE_TLS_REJECT_UNAUTHORIZED=0 pnpm dev`. Never use that in production.

Attachments are uploaded in one request each; in production set `BODY_SIZE_LIMIT=30M` (the Docker image does) or adapter-node rejects anything over 512 KB.

## Architecture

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

- **Sync** per folder: the newest 500 messages first, older ones when you scroll; new messages by UID, flag changes via CONDSTORE, deletions by comparing UIDs. INBOX changes are pushed (IDLE), other folders are checked every 2 minutes and after every change made in Postis.
- **Writing**: Markdown in a WYSIWYG editor (TipTap). Each message carries three alternative parts, simplest first: plain text, the Markdown (`text/markdown`, read back when a draft or sent message is opened again) and HTML, the last two made from the Markdown on the server. Drafts edited in another app lose the Markdown part; Postis then opens their plain text. Sent over SMTP with attachments. A copy goes to Sent, the original is marked answered or forwarded, drafts are saved to Drafts while typing (one Message-ID per message, so each save replaces the last). Uploads live in `CACHE_DIR/uploads` and are deleted after a week.
- **Sender addresses**: each account sends from its own address; aliases are stored in `mail_identity`. Replies and forwards use the address the original was sent to. The SMTP server has to allow them.
- **Conversations**: grouped by the first Message-ID in References (or the parent's conversation), shown from all folders of the account.
- **Search** runs on the IMAP server (`SEARCH`), so it finds uncached mail; hits are fetched into the cache. Supports `from:`, `to:`, `subject:`, `is:unread`, `is:starred`.
- **Filters and vacation** are Sieve over ManageSieve (RFC 5804, port 4190 of the IMAP host, STARTTLS). Postis owns one script named `postis` and keeps its rules inside it as a comment. Saving deactivates other scripts.
- **Security**: email HTML is sanitized (DOMPurify) and shown in a sandboxed iframe without scripts; a CSP blocks remote images until allowed. Attachments are served sandboxed; anything but images, PDF, text or media is download-only.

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

## Commits and releases

- [Conventional Commits](https://www.conventionalcommits.org/); user-facing changes get a one-line changeset (`pnpm changeset`).
- A push to `main` opens a `chore: release` PR. Merging it bumps the version, updates `CHANGELOG.md`, tags `vX.Y.Z` and publishes the amd64/arm64 image to `ghcr.io/bztes/vibes-postis`.
