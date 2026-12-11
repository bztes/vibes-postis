// Encrypts mail account passwords at rest. The key comes from APP_SECRET, so
// a stolen app.db (e.g. a backup) alone does not reveal the passwords.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { APP_SECRET } from '$app/env/private';

// The "postfack:" prefix is from the app's old name. Changing it would make stored passwords undecryptable.
const key = () => createHash('sha256').update(`postfack:${APP_SECRET}`).digest();

/** v1.<iv>.<tag>.<ciphertext>, base64url */
export function encrypt(plain: string) {
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', key(), iv);
	const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
	return ['v1', iv, cipher.getAuthTag(), data]
		.map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
		.join('.');
}

export function decrypt(sealed: string) {
	const [v, iv, tag, data] = sealed.split('.');
	if (v !== 'v1') throw new Error('Unknown secret format');
	const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
	decipher.setAuthTag(Buffer.from(tag, 'base64url'));
	return Buffer.concat([
		decipher.update(Buffer.from(data, 'base64url')),
		decipher.final()
	]).toString('utf8');
}
