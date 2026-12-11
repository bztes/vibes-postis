<!--
	Shows email HTML safely:
	- DOMPurify removes scripts, forms, event handlers and the like
	- the iframe is sandboxed without scripts (allow-same-origin only so we can size it)
	- a CSP inside blocks remote images, fonts and styles unless the user allows them,
	  so tracking pixels don't report that the mail was opened
-->
<script lang="ts" module>
	import DOMPurify from 'dompurify';

	let hooked = false;
	function setup() {
		if (hooked) return;
		hooked = true;
		DOMPurify.addHook('afterSanitizeAttributes', (node) => {
			if (node.tagName === 'A') {
				node.setAttribute('target', '_blank');
				node.setAttribute('rel', 'noopener noreferrer');
			}
		});
	}
</script>

<script lang="ts">
	let { html, allowRemote = false }: { html: string; allowRemote?: boolean } = $props();

	let height = $state(24);

	const srcdoc = $derived.by(() => {
		setup();
		const clean = DOMPurify.sanitize(html, {
			WHOLE_DOCUMENT: true,
			FORBID_TAGS: ['form', 'input', 'button', 'textarea', 'select', 'meta', 'base', 'link'],
			FORBID_ATTR: ['action', 'formaction']
		});
		const remote = allowRemote ? 'https: http:' : '';
		const csp = [
			"default-src 'none'",
			`img-src 'self' data: ${remote}`,
			`media-src 'self' ${remote}`,
			`style-src 'unsafe-inline' ${remote}`,
			`font-src data: ${remote}`
		].join('; ');
		const head = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><base target="_blank"><style>
			html { color-scheme: light; }
			body { margin: 0; padding: 0; font: 14px/1.55 ui-sans-serif, system-ui, sans-serif; color: #18181b; overflow-wrap: anywhere; }
			img { max-width: 100%; height: auto; }
			pre { white-space: pre-wrap; }
			blockquote { margin: 0.5em 0; padding-left: 0.75em; border-left: 2px solid #d4d4d8; color: #52525b; }
			a { color: #4f46e5; }
		</style>`;
		return clean.replace(/<head>/i, `<head>${head}`);
	});

	function fit(frame: HTMLIFrameElement) {
		const measure = () => {
			// the body, not the root: the root is never shorter than the frame itself,
			// so the frame could grow but never shrink to a short message
			const body = frame.contentDocument?.body;
			if (body)
				height = Math.max(
					24,
					body.scrollHeight,
					Math.ceil(body.getBoundingClientRect().height) + 4
				);
		};
		let observer: ResizeObserver | undefined;
		const onload = () => {
			measure();
			observer?.disconnect();
			observer = new ResizeObserver(measure);
			if (frame.contentDocument?.body) observer.observe(frame.contentDocument.body);
		};
		frame.addEventListener('load', onload);
		return () => {
			frame.removeEventListener('load', onload);
			observer?.disconnect();
		};
	}
</script>

<iframe
	title="Message content"
	class="block w-full border-0"
	style:height="{height}px"
	sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
	{srcdoc}
	{@attach fit}
></iframe>
