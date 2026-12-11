/**
 * Passkeys (WebAuthn). A passkey is a whole login on its own: the device proves
 * possession and asks for a fingerprint, face or PIN (user verification), so it
 * stands in for both the password and the second factor.
 */
import { randomBytes } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import {
	generateAuthenticationOptions,
	generateRegistrationOptions,
	verifyAuthenticationResponse,
	verifyRegistrationResponse,
	type AuthenticationResponseJSON,
	type RegistrationResponseJSON
} from '@simplewebauthn/server';
import { isoBase64URL, isoUint8Array } from '@simplewebauthn/server/helpers';
import { getRequestEvent } from '$app/server';
import { db } from './db/app';
import { credential, type PasskeyData } from './db/app/schema';

const RP_NAME = 'Postis';
const CHALLENGE_COOKIE = 'passkey_challenge';
const CHALLENGE_TTL = 5 * 60 * 1000;

/** The site the passkeys belong to: this host (behind a proxy, set ORIGIN). */
function relyingParty() {
	const { url } = getRequestEvent();
	return { rpID: url.hostname, origin: url.origin };
}

/** WebAuthn user handle: the user id, so a device keeps one passkey per user. */
export const userHandle = (userId: string) =>
	isoBase64URL.fromBuffer(isoUint8Array.fromUTF8String(userId));

// --- challenges ---------------------------------------------------------------
// Kept on the server (single process), the browser only gets a random key to it.
// Each challenge works once.

type Pending = { challenge: string; userId: string | null; expires: number };
const pending = new Map<string, Pending>();

function saveChallenge(challenge: string, userId: string | null) {
	const now = Date.now();
	for (const [k, p] of pending) if (p.expires < now) pending.delete(k);
	const key = randomBytes(16).toString('base64url');
	pending.set(key, { challenge, userId, expires: now + CHALLENGE_TTL });
	getRequestEvent().cookies.set(CHALLENGE_COOKIE, key, {
		path: '/',
		httpOnly: true,
		sameSite: 'strict',
		maxAge: CHALLENGE_TTL / 1000
	});
}

function takeChallenge(userId: string | null) {
	const { cookies } = getRequestEvent();
	const key = cookies.get(CHALLENGE_COOKIE);
	cookies.delete(CHALLENGE_COOKIE, { path: '/' });
	const p = key ? pending.get(key) : undefined;
	if (key) pending.delete(key);
	if (!p || p.expires < Date.now() || p.userId !== userId) return null;
	return p.challenge;
}

// --- managing ---------------------------------------------------------------

const passkeysOf = (userId: string) =>
	and(eq(credential.userId, userId), eq(credential.type, 'passkey'));

async function rowsOf(userId: string) {
	const rows = await db.select().from(credential).where(passkeysOf(userId));
	return rows.map((r) => ({ ...r, data: r.data as PasskeyData }));
}

export async function listPasskeys(userId: string) {
	const rows = await rowsOf(userId);
	return rows
		.map((r) => ({
			id: r.id,
			name: r.data.name,
			backedUp: r.data.backedUp,
			createdAt: r.createdAt,
			lastUsedAt: r.lastUsedAt
		}))
		.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

/** Credential ids the user can still sign in with (for the browser's passkey list). */
export async function acceptedCredentialIds(userId: string) {
	return (await rowsOf(userId)).map((r) => r.data.credentialId);
}

export async function removePasskey(userId: string, id: string) {
	await db.delete(credential).where(and(passkeysOf(userId), eq(credential.id, id)));
}

export async function renamePasskey(userId: string, id: string, name: string) {
	const [row] = await db
		.select()
		.from(credential)
		.where(and(passkeysOf(userId), eq(credential.id, id)));
	if (!row) return;
	await db
		.update(credential)
		.set({ data: { ...(row.data as PasskeyData), name } })
		.where(eq(credential.id, row.id));
}

// --- registering ------------------------------------------------------------

export async function registrationOptions(user: { id: string; email: string; name: string }) {
	const { rpID } = relyingParty();
	const existing = await rowsOf(user.id);
	const options = await generateRegistrationOptions({
		rpName: RP_NAME,
		rpID,
		userID: isoUint8Array.fromUTF8String(user.id),
		userName: user.email,
		userDisplayName: user.name || user.email,
		attestationType: 'none',
		// the same device can't be added twice
		excludeCredentials: existing.map((r) => ({
			id: r.data.credentialId,
			transports: r.data.transports
		})),
		authenticatorSelection: { residentKey: 'required', userVerification: 'required' }
	});
	saveChallenge(options.challenge, user.id);
	return options;
}

/** Stores the new passkey if the browser's answer checks out. Returns false otherwise. */
export async function finishRegistration(
	userId: string,
	response: RegistrationResponseJSON,
	name: string
) {
	const challenge = takeChallenge(userId);
	if (!challenge) return false;
	const { rpID, origin } = relyingParty();
	const result = await verifyRegistrationResponse({
		response,
		expectedChallenge: challenge,
		expectedOrigin: origin,
		expectedRPID: rpID,
		requireUserVerification: true
	}).catch(() => null);
	if (!result?.verified) return false;

	const { credential: cred, credentialBackedUp } = result.registrationInfo;
	await db.insert(credential).values({
		userId,
		type: 'passkey',
		data: {
			credentialId: cred.id,
			publicKey: isoBase64URL.fromBuffer(cred.publicKey),
			counter: cred.counter,
			transports: cred.transports,
			backedUp: credentialBackedUp,
			name
		}
	});
	return true;
}

// --- signing in -------------------------------------------------------------

/** Options for "pick any passkey of this site": no user is known yet. */
export async function authenticationOptions() {
	const { rpID } = relyingParty();
	const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
	saveChallenge(options.challenge, null);
	return options;
}

/**
 * Checks a passkey sign-in. Returns the user id, `unknown` when the passkey
 * isn't (or no longer) registered here, or null when the check failed.
 */
export async function finishAuthentication(response: AuthenticationResponseJSON) {
	const challenge = takeChallenge(null);
	if (!challenge) return null;
	const [row] = await db
		.select()
		.from(credential)
		.where(
			and(
				eq(credential.type, 'passkey'),
				sql`json_extract(${credential.data}, '$.credentialId') = ${response.id}`
			)
		);
	if (!row) return 'unknown' as const;
	const data = row.data as PasskeyData;

	const { rpID, origin } = relyingParty();
	const result = await verifyAuthenticationResponse({
		response,
		expectedChallenge: challenge,
		expectedOrigin: origin,
		expectedRPID: rpID,
		requireUserVerification: true,
		credential: {
			id: data.credentialId,
			publicKey: isoBase64URL.toBuffer(data.publicKey),
			counter: data.counter,
			transports: data.transports
		}
	}).catch(() => null);
	if (!result?.verified) return null;

	const { newCounter, credentialBackedUp } = result.authenticationInfo;
	await db
		.update(credential)
		.set({
			data: { ...data, counter: newCounter, backedUp: credentialBackedUp },
			lastUsedAt: new Date()
		})
		.where(eq(credential.id, row.id));
	return row.userId;
}
