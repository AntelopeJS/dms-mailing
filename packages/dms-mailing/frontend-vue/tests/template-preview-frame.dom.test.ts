import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, reactive } from 'vue'
import TemplatePreviewFrame from '../app/components/TemplatePreviewFrame.vue'
import { flush, mount, stubNuxtGlobals } from './helpers/nuxt-globals'
import { elementAs } from './helpers/narrow'
import { stubApiData } from './helpers/api-data'
import { mailingWrites, stubAuthFetch } from './helpers/auth-fetch'

/**
 * Past the frame's debounce before it reads.
 */
const DEBOUNCE_WAIT_MS = 400

const api = { preview: vi.fn() }

const skeleton = (host: HTMLElement) => host.querySelector('uskeleton')
const placeholder = (host: HTMLElement) =>
	host.querySelector('[data-preview-placeholder]')
const fallback = (host: HTMLElement) =>
	host.querySelector('[data-preview-fallback]')

async function pass(ms: number): Promise<void> {
	await vi.advanceTimersByTimeAsync(ms)
	await flush()
}

const settle = () => pass(DEBOUNCE_WAIT_MS)

type SeenReport = (entries: { isIntersecting: boolean }[]) => void

/** Stands in for the browser's observer; the result scrolls the frame into view. */
function stubScrollIntoView(): () => Promise<void> {
	const reports: SeenReport[] = []
	vi.stubGlobal(
		'IntersectionObserver',
		class {
			observe = vi.fn()
			disconnect = vi.fn()
			constructor(report: SeenReport) {
				reports.push(report)
			}
		},
	)
	return async () => {
		await flush()
		reports.forEach((report) => report([{ isIntersecting: true }]))
		await flush()
	}
}

/** Answers every preview; the result fills with the locale of each request. */
function recordAskedLocales(): string[] {
	const locales: string[] = []
	api.preview.mockImplementation(
		(_id: string, { locale }: { locale: string }) => {
			locales.push(locale)
			return { html: '<p>Hello</p>' }
		},
	)
	return locales
}

beforeEach(() => {
	vi.useFakeTimers()
	stubNuxtGlobals()
	stubApiData()
	api.preview.mockReset()
	stubAuthFetch().respond(mailingWrites({ preview: api.preview }))
})

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

describe('TemplatePreviewFrame', () => {
	it('holds a skeleton from its first render until the HTML is in', async () => {
		api.preview.mockResolvedValue({ html: '<p>Hello</p>' })
		const view = mount(TemplatePreviewFrame, { templateId: 't1', width: 600 })
		expect(skeleton(view.host)).not.toBeNull()
		expect(view.host.querySelector('iframe')).toBeNull()
		await settle()
		expect(skeleton(view.host)).toBeNull()
		expect(view.host.querySelector('iframe')?.getAttribute('srcdoc')).toContain(
			'Hello',
		)
		view.unmount()
	})

	it('waits on a blank sheet, never a skeleton, as a lazy thumbnail', async () => {
		api.preview.mockResolvedValue({ html: '<p>Hello</p>' })
		const view = mount(TemplatePreviewFrame, {
			templateId: 't1',
			width: 600,
			lazy: true,
		})
		await settle()
		expect(skeleton(view.host)).toBeNull()
		expect(placeholder(view.host)).not.toBeNull()
		expect(view.host.querySelector('iframe')).toBeNull()
		view.unmount()
	})

	it('shows its fallback when the preview cannot be read, not a skeleton for ever', async () => {
		api.preview.mockRejectedValue(new Error('500'))
		const view = mount(TemplatePreviewFrame, { templateId: 't1', width: 600 })
		await settle()
		expect(skeleton(view.host)).toBeNull()
		expect(fallback(view.host)?.textContent).toContain(
			'dms_mailing.common.preview_unavailable',
		)
		view.unmount()
	})

	it('keeps the last language asked when an older preview answers late', async () => {
		const answers = new Map<string, (html: string) => void>()
		api.preview.mockImplementation(
			(_id: string, { locale }: { locale: string }) =>
				new Promise((resolve) =>
					answers.set(locale, (html) => resolve({ html })),
				),
		)
		const props = reactive({ templateId: 't1', width: 600, locale: 'en' })
		const view = mount(() => h(TemplatePreviewFrame, props), {})
		await settle()
		props.locale = 'fr'
		await settle()
		answers.get('fr')?.('<p>Bonjour</p>')
		answers.get('en')?.('<p>Hello</p>')
		await flush()
		expect(view.host.querySelector('iframe')?.getAttribute('srcdoc')).toContain(
			'Bonjour',
		)
		view.unmount()
	})

	it('keeps the box its size while it waits', () => {
		const view = mount(TemplatePreviewFrame, {
			templateId: 't1',
			width: 600,
			scale: 0.4,
			lazy: true,
		})
		const box = elementAs(view.host.firstElementChild, HTMLElement)
		expect(box.style.width).toBe('240px')
		expect(box.style.height).toBe('192px')
		view.unmount()
	})
})

describe('TemplatePreviewFrame requests', () => {
	it('asks for a lazy thumbnail once, as soon as it is seen', async () => {
		api.preview.mockResolvedValue({ html: '<p>Hello</p>' })
		const scrollIntoView = stubScrollIntoView()
		const view = mount(TemplatePreviewFrame, {
			templateId: 't1',
			width: 600,
			lazy: true,
		})
		await settle()
		expect(api.preview).not.toHaveBeenCalled()
		await scrollIntoView()
		expect(api.preview).toHaveBeenCalledTimes(1)
		await settle()
		expect(api.preview).toHaveBeenCalledTimes(1)
		view.unmount()
	})

	it('asks once for a lazy thumbnail that changed just before it is seen', async () => {
		const askedLocales = recordAskedLocales()
		const scrollIntoView = stubScrollIntoView()
		const props = reactive({
			templateId: 't1',
			width: 600,
			lazy: true,
			locale: 'en',
		})
		const view = mount(() => h(TemplatePreviewFrame, props), {})
		await settle()
		props.locale = 'fr'
		await pass(100)
		await scrollIntoView()
		await settle()
		expect(askedLocales).toEqual(['fr'])
		view.unmount()
	})

	it('asks once more, for the last value, when a drawn lazy thumbnail changes quickly', async () => {
		const askedLocales = recordAskedLocales()
		const scrollIntoView = stubScrollIntoView()
		const props = reactive({
			templateId: 't1',
			width: 600,
			lazy: true,
			locale: 'en',
		})
		const view = mount(() => h(TemplatePreviewFrame, props), {})
		await scrollIntoView()
		await settle()
		for (const locale of ['fr', 'de', 'nl']) {
			props.locale = locale
			await pass(50)
		}
		await settle()
		expect(askedLocales).toEqual(['en', 'nl'])
		view.unmount()
	})

	it('asks once, with its locale, when the locale of a frame that is not lazy arrives late', async () => {
		const askedLocales = recordAskedLocales()
		const props = reactive({ templateId: 't1', width: 600, locale: '' })
		const view = mount(() => h(TemplatePreviewFrame, props), {})
		await pass(40)
		props.locale = 'fr'
		await settle()
		expect(askedLocales).toEqual(['fr'])
		view.unmount()
	})
})
