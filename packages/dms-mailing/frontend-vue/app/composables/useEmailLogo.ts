import design from 'virtual:dms-design'
import { logoSources } from '../utils/email-logo'
import type { LogoChoice, LogoSources } from '../utils/email-logo'

/**
 * Reads the logo a logo block draws from the design system. Call it in a
 * component's setup: it reads the DMS app and runtime configuration.
 */
export function useEmailLogo(): (choice: LogoChoice) => LogoSources {
	const { logo } = useDmsAppConfig().branding
	const clientBaseUrl = useDmsRuntimeConfig().public.dms?.clientBaseUrl ?? ''
	return (choice) => logoSources(logo, choice, clientBaseUrl, design.preview)
}
