import { defineEnvVars } from '@sveltejs/kit/env';
import { building } from '$app/env';
import * as v from 'valibot';

/** Trimmed string; unset or blank gives ''. */
const trimmed = v.pipe(v.optional(v.string(), ''), v.trim());

/** Trimmed string, or `fallback` when unset or blank. */
const withDefault = (fallback: string) =>
	v.pipe(
		trimmed,
		v.transform((value) => value || fallback)
	);

export const variables = defineEnvVars({
	APP_SECRET: {
		description:
			'Secret for encrypting mail account passwords, e.g. `openssl rand -hex 32`. Changing it makes stored passwords unreadable.',
		schema: building
			? v.optional(v.string())
			: v.pipe(v.string(), v.minLength(32, 'APP_SECRET must be at least 32 characters'))
	},
	DATA_DIR: {
		description:
			'Directory for the database (app.db) with users, accounts and settings. Back this up.',
		schema: withDefault('./data')
	},
	CACHE_DIR: {
		description: 'Directory for the mail cache (index + message files). Can be deleted any time.',
		schema: withDefault('./cache')
	},
	BLOB_CACHE_MB: {
		description: 'Size limit of the cached message files in MB. Default 2048.',
		schema: v.pipe(
			trimmed,
			v.check(
				(value) => value === '' || (Number.isInteger(Number(value)) && Number(value) >= 10),
				(issue) => `BLOB_CACHE_MB must be a whole number of at least 10, got '${issue.input}'`
			),
			v.transform((value) => (value ? Number(value) : 2048))
		)
	}
});
