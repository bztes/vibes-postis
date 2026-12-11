type Address = { name: string; address: string };

/** Short date for message lists: time today, day + month this year, full date before. */
export function listDate(date: Date, now = new Date()) {
	const sameDay = date.toDateString() === now.toDateString();
	if (sameDay) return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
	if (date.getFullYear() === now.getFullYear())
		return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
	return date.toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: '2-digit' });
}

export function fullDate(date: Date) {
	return date.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' });
}

export const displayName = (a: Address | undefined) => (a ? a.name || a.address : '');

export const displayNames = (list: Address[]) => list.map(displayName).join(', ') || '(nobody)';

export const formatAddress = (a: Address) => (a.name ? `${a.name} <${a.address}>` : a.address);

export function fileSize(bytes: number) {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
