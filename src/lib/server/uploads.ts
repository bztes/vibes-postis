// Attachments of messages being written. Uploaded once while composing and
// referenced by id from drafts and the final message. They live in the cache
// folder because they are only needed for a while: drafts on the server keep
// their own copy, and files older than a week are deleted.
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cacheDir } from './db/cache';

const root = join(cacheDir, 'uploads');
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export type UploadInfo = { id: string; name: string; type: string; size: number };

const ID = /^[0-9a-f-]{36}$/;
const dirOf = (userId: string) => join(root, userId.replace(/[^0-9a-zA-Z-]/g, ''));

export async function saveUpload(
	userId: string,
	file: { name: string; type: string; content: Uint8Array }
): Promise<UploadInfo> {
	const info: UploadInfo = {
		id: randomUUID(),
		name: file.name.replace(/[\r\n"\\/]/g, '_').slice(0, 200) || 'attachment',
		type: file.type || 'application/octet-stream',
		size: file.content.byteLength
	};
	const dir = dirOf(userId);
	await mkdir(dir, { recursive: true });
	await writeFile(join(dir, info.id), file.content);
	await writeFile(join(dir, `${info.id}.json`), JSON.stringify(info));
	return info;
}

/** null when unknown, expired or not this user's. */
export async function readUpload(userId: string, id: string) {
	if (!ID.test(id)) return null;
	const dir = dirOf(userId);
	try {
		const info = JSON.parse(await readFile(join(dir, `${id}.json`), 'utf8')) as UploadInfo;
		return { ...info, content: await readFile(join(dir, id)) };
	} catch {
		return null;
	}
}

export async function uploadInfo(userId: string, id: string) {
	if (!ID.test(id)) return null;
	try {
		return JSON.parse(await readFile(join(dirOf(userId), `${id}.json`), 'utf8')) as UploadInfo;
	} catch {
		return null;
	}
}

export async function deleteUploads(userId: string, ids: string[]) {
	const dir = dirOf(userId);
	for (const id of ids.filter((i) => ID.test(i))) {
		await rm(join(dir, id), { force: true });
		await rm(join(dir, `${id}.json`), { force: true });
	}
}

export async function pruneUploads() {
	let entries: string[];
	try {
		entries = (await readdir(root, { recursive: true })).map(String);
	} catch {
		return;
	}
	for (const rel of entries) {
		const path = join(root, rel);
		const s = await stat(path).catch(() => null);
		if (s?.isFile() && Date.now() - s.mtimeMs > MAX_AGE) await rm(path, { force: true });
	}
}
