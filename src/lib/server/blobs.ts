// Full messages as files, named by their sha256: cache/blobs/ab/cd/<hash>.
// Size-limited; the oldest unused files are deleted first. A missing file is
// simply fetched from IMAP again.
import { createHash } from 'node:crypto';
import {
	mkdir,
	readdir,
	readFile,
	rename,
	stat,
	unlink,
	utimes,
	writeFile
} from 'node:fs/promises';
import { join } from 'node:path';
import { BLOB_CACHE_MB } from '$app/env/private';
import { cacheDir } from './db/cache';

const root = join(cacheDir, 'blobs');
const pathOf = (hash: string) => join(root, hash.slice(0, 2), hash.slice(2, 4), hash);

export async function putBlob(data: Buffer) {
	const hash = createHash('sha256').update(data).digest('hex');
	const path = pathOf(hash);
	try {
		await stat(path);
	} catch {
		await mkdir(join(path, '..'), { recursive: true });
		// write + rename, so a crash never leaves a half-written file under the final name
		const tmp = `${path}.${process.pid}.tmp`;
		await writeFile(tmp, data);
		await rename(tmp, path);
	}
	return hash;
}

export async function getBlob(hash: string | null) {
	if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
	const path = pathOf(hash);
	try {
		const data = await readFile(path);
		// mtime = last use, for pruning
		const now = new Date();
		await utimes(path, now, now).catch(() => {});
		return data;
	} catch {
		return null;
	}
}

/** Delete the least recently used files until the cache is below its size limit. */
export async function pruneBlobs() {
	const limit = BLOB_CACHE_MB * 1024 * 1024;
	const files: { path: string; size: number; used: number }[] = [];
	let total = 0;
	let entries: string[];
	try {
		entries = (await readdir(root, { recursive: true })).map(String);
	} catch {
		return;
	}
	for (const rel of entries) {
		const path = join(root, rel);
		const s = await stat(path).catch(() => null);
		if (!s?.isFile()) continue;
		files.push({ path, size: s.size, used: s.mtimeMs });
		total += s.size;
	}
	if (total <= limit) return;
	files.sort((a, b) => a.used - b.used);
	for (const f of files) {
		if (total <= limit * 0.9) break;
		await unlink(f.path).catch(() => {});
		total -= f.size;
	}
}
