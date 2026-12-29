import type { SetupFacts } from '../../app/utils/overview-setup'

/** Setup facts with every step complete unless overridden. */
export const setupFacts = (
	overrides: Partial<SetupFacts> = {},
): SetupFacts => ({
	isProviderConnected: true,
	isSenderSet: true,
	liveTemplateCount: 1,
	hasTestSend: true,
	...overrides,
})
