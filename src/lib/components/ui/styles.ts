/**
 * Styles shared beyond their own component: Button's look also goes on links, Input's on
 * Textarea and Select. Styles used by one component only live in its `<script module>`.
 */
import { tv, type VariantProps } from 'tailwind-variants';

export const button = tv({
	base: [
		'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap select-none',
		'transition-[background-color,color,transform,opacity] duration-150 active:scale-[0.97]',
		'focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none',
		'disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0'
	],
	variants: {
		variant: {
			primary: 'bg-primary text-primary-foreground shadow-xs hover:bg-primary-hover',
			secondary: 'border border-line bg-surface text-fg shadow-xs hover:bg-raised',
			/** filled but quiet, for buttons inside a card or panel */
			soft: 'bg-raised text-fg hover:bg-line',
			ghost: 'text-muted hover:bg-raised hover:text-fg',
			danger: 'bg-danger text-danger-foreground shadow-xs hover:bg-danger-hover',
			'danger-ghost': 'text-danger hover:bg-danger/10'
		},
		size: {
			xs: 'h-7 rounded-md px-2 text-xs [&_svg]:size-3.5',
			sm: 'h-8 px-2.5 text-sm',
			md: 'h-9 px-3.5 text-sm',
			lg: 'h-11 px-5 text-base',
			icon: 'size-8',
			'icon-xs': 'size-7 rounded-md [&_svg]:size-3.5'
		}
	},
	defaultVariants: { variant: 'primary', size: 'md' }
});
export type ButtonVariants = VariantProps<typeof button>;

/** the look of every text field: Input, Textarea and Select share it */
export const input = tv({
	base: [
		'block w-full rounded-lg border border-line bg-surface px-3 text-sm text-fg shadow-xs placeholder:text-muted/70',
		'transition-colors focus:border-ring focus:ring-3 focus:ring-ring/20 focus:outline-none',
		'aria-invalid:border-danger aria-invalid:focus:ring-danger/20',
		'disabled:cursor-not-allowed disabled:bg-raised disabled:text-muted'
	],
	variants: {
		size: { sm: 'h-8 text-xs', md: 'h-9', lg: 'h-11 text-base' },
		mono: { true: 'font-mono' }
	},
	defaultVariants: { size: 'md' }
});
export type InputVariants = VariantProps<typeof input>;
