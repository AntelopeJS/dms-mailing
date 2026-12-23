<script setup lang="ts">
import { computed, onBeforeMount, onMounted, onServerPrefetch, ref } from 'vue'
import type { TemplateContent, TemplateContentResponse } from '../types/mailing'
import { useServedContentRead } from '../composables/useMailingReads'
import { useRecordLabel } from '../composables/useEditorContext'
import { templateIdFrom } from '../utils/editor-route'
import { BLOCK_COMPONENT_NAMES, flattenBlocks } from '../utils/blocks'
import { TEMPLATES_PATH } from '../utils/pages'
import type { EditorRouteParams } from '../utils/editor-route'

/**
 * What draws the paper and the bars above it, whatever the template holds.
 * The editor opens once these and the renderers of its blocks are loaded, so
 * nothing moves the paper as it arrives; the side panes fill their columns.
 */
const PAPER_COMPONENTS = [
	'MailingEditorWorkspace',
	'MailingEditorToolbar',
	'MailingEditorNotice',
	'MailingEditorCanvas',
	'MailingEditorEnvelope',
	'MailingEditorBlockList',
	'MailingTokenText',
	'DmsRowButton',
]

interface Props {
	routeParams?: EditorRouteParams
}

const props = defineProps<Props>()

const { t } = useI18n()
const route = useDmsRoute()
const setRecordLabel = useRecordLabel()

const templateId = computed(() => templateIdFrom(props.routeParams, route.path))
const contentRead = useServedContentRead(templateId)
const locale = ref<string | null>(
	route.query.locale ? String(route.query.locale) : null,
)

const loaded = ref<TemplateContentResponse | null>(null)
const loading = ref(true)
const failed = ref(false)
const generation = ref(0)

/** The registered names of the renderers `content` needs. */
function renderersOf(content: TemplateContent): string[] {
	const blocks = Object.values(content.locales).flatMap((locale) =>
		flattenBlocks(locale.blocks),
	)
	return [...new Set(blocks.map((block) => BLOCK_COMPONENT_NAMES[block.type]))]
}

async function readWithRenderers(): Promise<TemplateContentResponse> {
	const response = await contentRead.read()
	await preloadDmsComponents(renderersOf(response.content))
	return response
}

function show(response: TemplateContentResponse): void {
	loaded.value = response
	loading.value = false
	generation.value += 1
}

async function load(): Promise<void> {
	failed.value = false
	try {
		const [response] = await Promise.all([
			readWithRenderers(),
			preloadDmsComponents(PAPER_COMPONENTS),
		])
		show(response)
		setRecordLabel(response.template.name)
	} catch {
		failed.value = true
		loading.value = false
	}
}

async function retry(): Promise<void> {
	loading.value = true
	await load()
}

const errorActions = computed(() => [
	{
		label: t('dms_mailing.editor.states.back'),
		icon: 'i-ph-arrow-left',
		color: 'neutral' as const,
		variant: 'outline' as const,
		onClick: () => navigateDms(TEMPLATES_PATH),
	},
	{
		label: t('dms_mailing.editor.states.retry'),
		icon: 'i-ph-arrows-clockwise',
		onClick: () => retry(),
	},
])

onServerPrefetch(async () => {
	const response = await contentRead.read().catch(() => null)
	if (response) show(response)
})
onBeforeMount(() => {
	const response = contentRead.served()
	if (response) show(response)
})
onMounted(() => {
	if (loaded.value) setRecordLabel(loaded.value.template.name)
	else void load()
})
</script>

<template>
	<div class="flex h-full min-h-0 flex-1 flex-col">
		<MailingEditorLoading v-if="loading" />

		<div
			v-else-if="failed || !loaded"
			class="flex flex-1 items-center justify-center p-8"
		>
			<DmsEmptyState
				variant="error"
				hatched
				:title="t('dms_mailing.editor.states.error_title')"
				:actions="errorActions"
			>
				<p>{{ t('dms_mailing.editor.states.error_description') }}</p>
				<p class="text-2xs font-label mt-2 text-dimmed">
					GET /api/mailing/templates/{{ templateId }}/content
				</p>
			</DmsEmptyState>
		</div>

		<MailingEditorWorkspace
			v-else
			:key="`${templateId}-${generation}`"
			v-model:locale="locale"
			:loaded="loaded"
			:template-id="templateId"
			:reload="load"
			@renamed="setRecordLabel"
		/>
	</div>
</template>
