import { createContext } from 'svelte';

/** Whether the sidebar is open on small screens, where it is a drawer. */
export class Nav {
	open = $state(false);
}

export const [getNav, setNav] = createContext<Nav>();
