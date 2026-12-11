// In-process change notifications: the sync engine emits, live queries listen.
import { EventEmitter } from 'node:events';

export type ChangeEvent =
	/** messages or counts in a folder changed */
	| { type: 'folder'; accountId: string; folderId: number }
	/** folder list, account added/removed or sync status changed */
	| { type: 'account'; accountId: string; userId?: string };

const key = Symbol.for('postis.events');
const g = globalThis as unknown as Record<symbol, EventEmitter>;
const emitter = (g[key] ??= new EventEmitter().setMaxListeners(0));

export function emitChange(event: ChangeEvent) {
	emitter.emit('change', event);
}

/**
 * Yields once right away, then after every matching change. Bursts (e.g.
 * during a sync) are merged. Stops listening when the consumer stops iterating.
 */
export async function* watch(match: (e: ChangeEvent) => boolean, settleMs = 150) {
	let pending = true;
	let wake: (() => void) | null = null;
	const listener = (e: ChangeEvent) => {
		if (!match(e)) return;
		pending = true;
		wake?.();
	};
	emitter.on('change', listener);
	try {
		while (true) {
			if (!pending) {
				await new Promise<void>((r) => (wake = r));
				wake = null;
				await new Promise((r) => setTimeout(r, settleMs));
			}
			pending = false;
			yield;
		}
	} finally {
		emitter.off('change', listener);
	}
}
