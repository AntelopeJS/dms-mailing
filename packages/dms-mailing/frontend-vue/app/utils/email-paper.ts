import resolved from 'virtual:dms-design/resolved'

const COLOUR = /^(?:#|rgba?\()/
const TAILWIND_PALETTE = '--color-'

/**
 * The light value of each colour of the design system that is not a Tailwind
 * palette step: the values the sent e-mail reads. E-mails are light only: a
 * surface that shows one (the editor's paper, a preview frame) sets these, so
 * the theme classes inside it draw the e-mail's colours in dark mode too.
 * Shadows and rings, which are not plain colours, stay the page's.
 */
export const EMAIL_PAPER_STYLE: Readonly<Record<string, string>> =
	Object.fromEntries(
		Object.entries(resolved.light).filter(
			([name, value]) =>
				COLOUR.test(value) && !name.startsWith(TAILWIND_PALETTE),
		),
	)
