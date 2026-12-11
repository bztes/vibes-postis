// Cache (mail index): rebuilt from IMAP. `pnpm db:cache:generate` recreates the
// migrations from scratch; a changed migration wipes the cache on next start.
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
	schema: './src/lib/server/db/cache/schema.ts',
	out: './drizzle/cache',
	dialect: 'sqlite',
	dbCredentials: { url: `file:${process.env.CACHE_DIR?.trim() || './cache'}/index.db` },
	verbose: true,
	strict: true
});
