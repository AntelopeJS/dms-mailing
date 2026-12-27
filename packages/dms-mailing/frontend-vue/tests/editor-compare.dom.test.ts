import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import EditorCompare from '../app/components/editor/EditorCompare.vue'
import { mailingWrites, stubAuthFetch } from './helpers/auth-fetch'
import { elementWithText } from './helpers/dom'
import { flush, mount, stubNuxtGlobals } from './helpers/nuxt-globals'
import { SegmentedControlStub } from './helpers/segmented-control-stub'

const LOCALE = { subject: 'Hi', preheader: '', blocks: [] }
const CONTENT = { locales: { en: LOCALE, fr: LOCALE } }

beforeEach(() => {
	stubNuxtGlobals()
})

afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

it('compares the language chosen when the first one answers late', async () => {
	const answers: Array<(locale: string) => void> = []
	stubAuthFetch().respond(
		mailingWrites({
			preview: () =>
				new Promise((resolve) =>
					answers.push((locale) =>
						resolve({ locale, subject: locale, html: locale }),
					),
				),
		}),
	)
	const view = mount(
		EditorCompare,
		{
			templateId: 't1',
			locale: 'en',
			locales: ['en', 'fr'],
			content: CONTENT,
			publishedContent: CONTENT,
		},
		{ UTabs: SegmentedControlStub },
	)
	await flush()
	elementWithText(view.host, 'button[role="radio"]', 'FR').click()
	await flush()
	answers.slice(2).forEach((answer) => answer('fr'))
	await flush()
	answers.slice(0, 2).forEach((answer) => answer('en'))
	await flush()
	const frames = [...view.host.querySelectorAll('iframe')]
	expect(frames.map((frame) => frame.getAttribute('srcdoc'))).toEqual([
		'fr',
		'fr',
	])
	view.unmount()
})
