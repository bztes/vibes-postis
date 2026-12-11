const REMOTE =
	/(?:\b(?:src|background|srcset|poster)\s*=\s*["']?\s*(?:https?:)?\/\/)|(?:url\(\s*["']?\s*(?:https?:)?\/\/)|(?:@import)/i;

/** Whether the HTML would load anything from the internet (images, fonts, styles). */
export const hasRemoteContent = (html: string) => REMOTE.test(html);
