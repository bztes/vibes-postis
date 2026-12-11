import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { building } from '$app/env';
import { DATA_DIR } from '$app/env/private';
import * as schema from './schema';

const dataDir = resolve(DATA_DIR);
if (!building) mkdirSync(dataDir, { recursive: true });

const client = createClient({ url: building ? ':memory:' : `file:${join(dataDir, 'app.db')}` });

export const db = drizzle(client, { schema });

/** Apply pending migrations from drizzle/app. Runs once on server start. */
export async function runMigrations() {
	await client.execute('PRAGMA journal_mode = WAL');
	await client.execute('PRAGMA foreign_keys = ON');
	await migrate(db, { migrationsFolder: 'drizzle/app' });
}
