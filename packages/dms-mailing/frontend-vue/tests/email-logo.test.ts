import { describe, expect, it } from 'vitest'
import { NO_LOGO, logoSources } from '../app/utils/email-logo'
import type { BrandingLogos, LogoChoice } from '../app/utils/email-logo'

const BASE = 'https://dms.acme.com'
const PRIVATE_BASE = 'http://127.0.0.1:3457'
const SVG = '/logo.svg'
const LIGHT = 'https://cdn.acme.com/default-light.png'
const DARK = 'https://cdn.acme.com/default-dark.png'
const ICON = 'https://cdn.acme.com/icon.png'
const ICON_DARK = 'https://cdn.acme.com/icon-dark.png'
const EMAIL_LIGHT = 'https://cdn.acme.com/email-light.png'
const EMAIL_DARK = 'https://cdn.acme.com/email-dark.png'

const choice = (
	format: LogoChoice['format'],
	variant: LogoChoice['variant'],
): LogoChoice => ({ format, variant })

const resolve = (
	logo: BrandingLogos | undefined,
	picked: LogoChoice,
	preview = false,
	base = BASE,
) => logoSources(logo, picked, base, preview)

const FULL: BrandingLogos = {
	default: { light: LIGHT, dark: DARK },
	collapsed: { light: ICON, dark: ICON_DARK },
}

describe('logo sources of a logo block', () => {
	it('draws the format own logos when there is no e-mail logo', () => {
		expect(resolve(FULL, choice('full', 'light'))).toEqual({
			src: LIGHT,
			darkSrc: '',
		})
		expect(resolve(FULL, choice('full', 'dark'))).toEqual({
			src: DARK,
			darkSrc: '',
		})
		expect(resolve(FULL, choice('collapsed', 'light'))).toEqual({
			src: ICON,
			darkSrc: '',
		})
		expect(resolve(FULL, choice('collapsed', 'dark'))).toEqual({
			src: ICON_DARK,
			darkSrc: '',
		})
	})

	it('swaps to the dark logo in dark mode only for Auto, and only when it differs from the light one', () => {
		expect(resolve(FULL, choice('full', 'auto'))).toEqual({
			src: LIGHT,
			darkSrc: DARK,
		})
		expect(
			resolve(
				{ default: { light: LIGHT, dark: LIGHT } },
				choice('full', 'auto'),
			),
		).toEqual({ src: LIGHT, darkSrc: '' })
		expect(
			resolve({ default: { light: LIGHT } }, choice('full', 'auto')),
		).toEqual({ src: LIGHT, darkSrc: '' })
	})

	it('reads the e-mail logo before the default one for the full format: a design system with one draws it', () => {
		const logo: BrandingLogos = {
			...FULL,
			email: { light: EMAIL_LIGHT, dark: EMAIL_DARK },
		}
		expect(resolve(logo, choice('full', 'auto'))).toEqual({
			src: EMAIL_LIGHT,
			darkSrc: EMAIL_DARK,
		})
		expect(resolve(logo, choice('full', 'dark')).src).toBe(EMAIL_DARK)
	})

	it('keeps the collapsed logo for the collapsed format beside an e-mail logo: a format the e-mail logo overrides fails it', () => {
		const logo: BrandingLogos = {
			...FULL,
			email: { light: EMAIL_LIGHT, dark: EMAIL_DARK },
		}
		expect(resolve(logo, choice('collapsed', 'auto'))).toEqual({
			src: ICON,
			darkSrc: ICON_DARK,
		})
		expect(
			resolve({ email: { light: EMAIL_LIGHT } }, choice('collapsed', 'light')),
		).toEqual(NO_LOGO)
	})

	it('falls back to the format own logo for a mode the e-mail logo leaves out', () => {
		const logo: BrandingLogos = { ...FULL, email: { light: EMAIL_LIGHT } }
		expect(resolve(logo, choice('full', 'auto'))).toEqual({
			src: EMAIL_LIGHT,
			darkSrc: DARK,
		})
	})

	it('drops an SVG, which Gmail and Outlook refuse, and does not fall back past it', () => {
		expect(
			resolve({ default: { light: SVG, dark: SVG } }, choice('full', 'auto')),
		).toEqual(NO_LOGO)
		expect(
			resolve(
				{ default: { light: LIGHT }, email: { light: SVG } },
				choice('full', 'light'),
			),
		).toEqual(NO_LOGO)
	})

	it('draws no logo at all for Auto when the light one is unusable, whatever the dark one is', () => {
		expect(
			resolve({ default: { light: SVG, dark: DARK } }, choice('full', 'auto')),
		).toEqual(NO_LOGO)
		expect(
			resolve({ default: { light: SVG, dark: DARK } }, choice('full', 'dark')),
		).toEqual({ src: DARK, darkSrc: '' })
	})

	it('drops a logo on a host a mail client cannot reach, and keeps it in a preview', () => {
		const logo: BrandingLogos = { email: { light: '/assets/logo-email.png' } }
		expect(resolve(logo, choice('full', 'light'), false, PRIVATE_BASE)).toEqual(
			NO_LOGO,
		)
		expect(resolve(logo, choice('full', 'light'), true, PRIVATE_BASE)).toEqual({
			src: `${PRIVATE_BASE}/assets/logo-email.png`,
			darkSrc: '',
		})
	})

	it('makes a root-relative logo absolute with the client base URL', () => {
		expect(
			resolve(
				{ default: { light: '/assets/logo.png' } },
				choice('full', 'light'),
			).src,
		).toBe(`${BASE}/assets/logo.png`)
	})

	it('draws nothing for a design system with no logo', () => {
		expect(resolve(undefined, choice('full', 'auto'))).toEqual(NO_LOGO)
		expect(resolve({}, choice('collapsed', 'dark'))).toEqual(NO_LOGO)
	})
})
