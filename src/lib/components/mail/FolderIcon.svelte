<script lang="ts">
	import InboxIcon from '@lucide/svelte/icons/inbox';
	import SendIcon from '@lucide/svelte/icons/send';
	import FilePenIcon from '@lucide/svelte/icons/file-pen';
	import ArchiveIcon from '@lucide/svelte/icons/archive';
	import ShieldAlertIcon from '@lucide/svelte/icons/shield-alert';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import StarIcon from '@lucide/svelte/icons/star';
	import FolderIcon from '@lucide/svelte/icons/folder';

	let { specialUse, class: className }: { specialUse: string | null; class?: string } = $props();

	const icons = {
		'\\Inbox': InboxIcon,
		'\\Sent': SendIcon,
		'\\Drafts': FilePenIcon,
		'\\Archive': ArchiveIcon,
		'\\Junk': ShieldAlertIcon,
		'\\Trash': Trash2Icon,
		'\\Flagged': StarIcon
	};
	const Icon = $derived(icons[specialUse as keyof typeof icons] ?? FolderIcon);
</script>

<Icon class={className} />
