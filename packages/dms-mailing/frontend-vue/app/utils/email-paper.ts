import resolved from 'virtual:dms-design/resolved'

const SHADOW = /shadow/

/**
 * The design system's colours that change with the colour mode, at their
 * light value. E-mails are light only: a surface that shows one (the editor's
 * paper, a preview frame) sets these, so the theme classes inside it draw the
 * e-mail's colours in dark mode too. Shadows stay the page's.
 */
export const EMAIL_PAPER_STYLE: Readonly<Record<string, string>> =
	Object.fromEntries(
		Object.entries(resolved.light).filter(
			([name, value]) => resolved.dark[name] !== value && !SHADOW.test(name),
		),
	)
