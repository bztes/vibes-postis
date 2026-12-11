// Attachments for a message being written. Returns the upload's id, which
// drafts and sending refer to (see server/uploads.ts).
import { error, json } from '@sveltejs/kit';
import { requireUserOr401 } from '#lib/server/auth.js';
import { MAX_UPLOAD_BYTES, saveUpload } from '#lib/server/uploads.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const me = requireUserOr401();
	const length = Number(request.headers.get('content-length') ?? 0);
	if (length > MAX_UPLOAD_BYTES + 64 * 1024) error(413, 'Attachments can be at most 25 MB');
	const file = (await request.formData()).get('file');
	if (!(file instanceof File)) error(400, 'No file');
	if (file.size > MAX_UPLOAD_BYTES) error(413, 'Attachments can be at most 25 MB');
	const info = await saveUpload(me.id, {
		name: file.name,
		type: file.type,
		content: new Uint8Array(await file.arrayBuffer())
	});
	return json(info);
};
