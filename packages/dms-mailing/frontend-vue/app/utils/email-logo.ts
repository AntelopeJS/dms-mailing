import { emailLogoUrl } from '#dms-layout/app/emails/components/index'
import type { LogoFormat, LogoVariant } from '../types/mailing'

/** One logo of the design system in its two color modes; a mode may be absent. */
interface LogoModes {
	light?: string
	dark?: string
}

/** The part of the design system's `branding.logo` a logo block reads. */
export interface BrandingLogos {
	default?: LogoModes
	collapsed?: LogoModes
	email?: LogoModes
}

/** What a logo block chooses among the design system's logos. */
export interface LogoChoice {
	format: LogoFormat
	variant: LogoVariant
}

/**
 * The addresses a logo block draws, `''` for none: `src` always, `darkSrc`
 * only when mail clients in dark mode swap to another image. No `src` means
 * no e-mail-compatible logo.
 */
export interface LogoSources {
	src: string
	darkSrc: string
}

/** The sources a logo block with no usable logo draws. */
export const NO_LOGO: LogoSources = { src: '', darkSrc: '' }

/** The color mode of a logo whose `variant` names one. */
type LogoMode = keyof LogoModes

/**
 * The logo a block draws, read from the design system the way the DMS e-mails
 * read theirs. The full format reads the e-mail logo first, then the default
 * one: the DMS draws its e-mail logo in place of the default logo. The
 * collapsed format reads the collapsed logo. Each is made absolute against
 * `clientBaseUrl` and kept only if a mail client can load it (`emailLogoUrl`;
 * a `preview` keeps private hosts and inlined images).
 */
export function logoSources(
	logo: BrandingLogos | undefined,
	choice: LogoChoice,
	clientBaseUrl: string,
	preview: boolean,
): LogoSources {
	const slots =
		choice.format === 'full' ? [logo?.email, logo?.default] : [logo?.collapsed]
	const urlOf = (mode: LogoMode): string =>
		emailLogoUrl(
			slots.map((slot) => slot?.[mode]).find(Boolean),
			clientBaseUrl,
			preview,
		)
	if (choice.variant === 'light') return { src: urlOf('light'), darkSrc: '' }
	if (choice.variant === 'dark') return { src: urlOf('dark'), darkSrc: '' }
	const src = urlOf('light')
	if (!src) return NO_LOGO
	const dark = urlOf('dark')
	return { src, darkSrc: dark === src ? '' : dark }
}
