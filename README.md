# Postis

A self-hosted webmail client for any IMAP server, e.g. [Kurir](https://github.com/bztes/vibes-kurir).

- Several mail accounts, conversations across folders, server-side search
- Plain-text compose with attachments, drafts saved while you type, sender aliases
- Filters and vacation replies via Sieve (ManageSieve)
- Email HTML sanitized and sandboxed, remote images blocked until you allow them
- No passwords: sign in with a passkey or an emailed sign-in link

> [!WARNING]
> Private, vibe-coded fun project. Put it behind https (e.g. Caddy) before exposing it to the internet.

## Setup

The image is `ghcr.io/bztes/vibes-postis` (amd64, arm64), tagged `latest`, `X.Y.Z` and `X.Y`.

```sh
mkdir postis && cd postis
curl -fsSLO https://raw.githubusercontent.com/bztes/vibes-postis/main/compose.yaml
curl -fsSL https://raw.githubusercontent.com/bztes/vibes-postis/main/.env.example -o .env
# in .env: set ORIGIN, and APP_SECRET (openssl rand -hex 32)
docker compose up -d
```

Open `ORIGIN`, create the first login (it is the admin), add a passkey and a mail account under Settings. Update with `docker compose pull && docker compose up -d`.

| Variable (`.env`) | Default   | Description                                                                         |
| ----------------- | --------- | ----------------------------------------------------------------------------------- |
| `ORIGIN`          |           | Required. The URL Postis is opened with, e.g. `http://server:3000`.                 |
| `APP_SECRET`      |           | Required. Encrypts stored mail passwords; changing it makes them unreadable.        |
| `DATA_DIR`        | `./data`  | Host path of the database (`app.db`): logins, accounts, settings. **Back this up.** |
| `CACHE_DIR`       | `./cache` | Host path of the mail cache. Rebuilt from IMAP, safe to delete.                     |
| `BLOB_CACHE_MB`   | `2048`    | Size limit of cached messages in MB.                                                |
| `PORT`            | `3000`    | Host port.                                                                          |

### Signing in

There are no passwords. Sign in with a passkey (add one under **Settings**; needs https or `localhost`) or with a sign-in link sent by email (set up the mail server under **Admin → Email**). Without a mail server, the link is written to the server log instead: `docker compose logs postis`.

Postis only works under `ORIGIN`: sign-in links point to it, passkeys belong to its host, and form submissions from any other URL fail with 403.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[AGPL-3.0-or-later](LICENSE)
