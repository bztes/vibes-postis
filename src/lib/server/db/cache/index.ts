import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { building } from '$app/env';
import { CACHE_DIR } from '$app/env/private';
import * as schema from './schema';

const MIGRATIONS = 'drizzle/cache';

export const cacheDir = resolve(CACHE_DIR);
const versionFile = join(cacheDir, 'VERSION');

/** Hash of the cache migrations: when they change, the old cache is thrown away. */
function schemaVersion() {
	const hash = createHash('sha256');
	for (const file of readdirSync(MIGRATIONS, { recursive: true }).map(String).sort()) {
		if (file.endsWith('.sql') || file.endsWith('.json')) {
			hash.update(file).update(readFileSync(join(MIGRATIONS, file)));
		}
	}
	return hash.digest('hex');
}

const version = building ? '' : schemaVersion();

if (!building) {
	if (existsSync(versionFile) && readFileSync(versionFile, 'utf8') !== version) {
		console.log('Cache schema changed, rebuilding the cache from IMAP');
		rmSync(cacheDir, { recursive: true, force: true });
	}
	mkdirSync(cacheDir, { recursive: true });
}

const client = createClient({ url: building ? ':memory:' : `file:${join(cacheDir, 'index.db')}` });

export const cache = drizzle(client, { schema });

/** Create the tables. Runs once on server start, before syncing. */
export async function prepareCache() {
	await client.execute('PRAGMA journal_mode = WAL');
	await client.execute('PRAGMA synchronous = NORMAL');
	await client.execute('PRAGMA foreign_keys = ON');
	await migrate(cache, { migrationsFolder: MIGRATIONS });
	writeFileSync(versionFile, version);
}
