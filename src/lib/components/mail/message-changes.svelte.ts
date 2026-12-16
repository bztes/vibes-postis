import { SvelteMap } from 'svelte/reactivity';
import type { MessageItem } from '#lib/remote/mail.remote.js';

/** What a change does to a message. */
export type Change = { gone?: true; seen?: boolean; flagged?: boolean };

/**
 * Changes to messages, sent to the server and not yet in the live queries,
 * applied on top of what the server last sent, so moves and flags show at
 * once: optimistic updates. (Live queries have no `withOverride`.)
 */
class MessageChanges {
	/** changes the server hasn't answered yet */
	sending = $state(0);
	/** by message id */
	#pending = new SvelteMap<number, Change>();

	/** Shows the change on these messages while `request` tells the server; undone if it fails. */
	async send(ids: number[], change: Change, request: () => Promise<unknown>) {
		for (const id of ids) this.#pending.set(id, { ...this.#pending.get(id), ...change });
		this.sending++;
		try {
			await request();
		} catch (e) {
			for (const id of ids) this.#pending.delete(id);
			throw e;
		} finally {
			this.sending--;
		}
	}

	/** New data from the server: once every change is answered, it shows them all. */
	confirm() {
		if (!this.sending) this.#pending.clear();
	}

	/** A message with its pending change. */
	message<T extends { id: number }>(m: T): T {
		const change = this.#pending.get(m.id);
		return change ? { ...m, ...change } : m;
	}

	/** Conversations with their pending change: the newest message's, else any message's. */
	conversations(items: MessageItem[]): MessageItem[] {
		if (!this.#pending.size) return items;
		const shown: MessageItem[] = [];
		for (const m of items) {
			const change = this.#conversationChange(m);
			if (!change) shown.push(m);
			else if (!change.gone) shown.push({ ...m, ...change });
		}
		return shown;
	}

	#conversationChange(m: MessageItem): Change | undefined {
		const newest = this.#pending.get(m.id);
		if (newest) return newest;
		for (const id of m.ids) {
			const change = this.#pending.get(id);
			if (change) return change;
		}
	}
}

export const messageChanges = new MessageChanges();
