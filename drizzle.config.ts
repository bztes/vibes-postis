// Important data (users, mail accounts, settings): proper migrations, backed up.
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
	schema: './src/lib/server/db/app/schema.ts',
	out: './drizzle/app',
	dialect: 'sqlite',
	dbCredentials: { url: `file:${process.env.DATA_DIR?.trim() || './data'}/app.db` },
	verbose: true,
	strict: true
});
