import { afterEach, describe, expect, it } from 'vitest';
import type { MessageItem } from '#lib/remote/mail.remote.js';
import { messageChanges } from './message-changes.svelte.js';

const item = (id: number, ids: number[], seen = true, flagged = false) =>
	({ id, ids, seen, flagged }) as MessageItem;

/** a command that finishes when told to */
function deferred() {
	let resolve!: () => void;
	let reject!: (e: Error) => void;
	const promise = new Promise<void>((res, rej) => ((resolve = res), (reject = rej)));
	return { send: () => promise, resolve, reject };
}

describe('messageChanges', () => {
	afterEach(() => messageChanges.confirm());

	it('hides moved conversations until the server answers and the list updates', async () => {
		const list = [item(2, [1, 2]), item(3, [3])];
		const cmd = deferred();
		const done = messageChanges.send([1, 2], { gone: true }, cmd.send);
		expect(messageChanges.sending).toBe(1);
		expect(messageChanges.conversations(list).map((m) => m.id)).toEqual([3]);

		// an update while sending keeps the change
		messageChanges.confirm();
		expect(messageChanges.conversations(list).map((m) => m.id)).toEqual([3]);

		cmd.resolve();
		await done;
		expect(messageChanges.sending).toBe(0);
		expect(messageChanges.conversations(list).map((m) => m.id)).toEqual([3]);
		messageChanges.confirm();
		expect(messageChanges.conversations(list).map((m) => m.id)).toEqual([2, 3]);
	});

	it('undoes a change the server refuses', async () => {
		const cmd = deferred();
		const done = messageChanges.send([1], { flagged: true }, cmd.send);
		expect(messageChanges.conversations([item(1, [1])])[0].flagged).toBe(true);
		cmd.reject(new Error('nope'));
		await expect(done).rejects.toThrow('nope');
		expect(messageChanges.conversations([item(1, [1])])[0].flagged).toBe(false);
	});

	it('shows the newest message’s change for a conversation', async () => {
		const cmd = deferred();
		const runs = [
			messageChanges.send([1, 2], { seen: true }, cmd.send),
			messageChanges.send([2], { seen: false }, cmd.send),
			messageChanges.send([4], { seen: true }, cmd.send)
		];
		const [a, b] = messageChanges.conversations([item(2, [1, 2]), item(5, [4, 5], false)]);
		expect(a.seen).toBe(false);
		expect(b.seen).toBe(true);
		cmd.resolve();
		await Promise.all(runs);
	});

	it('applies changes to the messages of a thread', async () => {
		const cmd = deferred();
		const done = messageChanges.send([1], { seen: true }, cmd.send);
		expect(messageChanges.message({ id: 1, seen: false }).seen).toBe(true);
		cmd.resolve();
		await done;
	});
});
