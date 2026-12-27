<script setup lang="ts">
import type { ReportedError } from '../../utils/api-error'
import { onMounted, watch } from 'vue'
import type { TemplateContentResponse } from '../../types/mailing'
import { useMailingApi } from '../../composables/useMailingApi'
import { useEditorReads } from '../../composables/useMailingReads'
import { provideEditorContext } from '../../composables/useEditorContext'
import { useEditorActions } from '../../composables/useEditorActions'
import { useEditorSession } from '../../composables/useEditorSession'
import {
	useEditorLeaveGuard,
	useEditorShortcuts,
} from '../../composables/useEditorShortcuts'
import { createEditorState } from '../../composables/useTemplateEditor'

interface Props {
	loaded: TemplateContentResponse
	templateId: string
	reload: () => Promise<void>
}

const props = defineProps<Props>()
const locale = defineModel<string | null>('locale', { default: null })
/** Test data typed and not saved, which outlives a reload of the editor. */
const unsavedTestData = defineModel<string | null>('unsavedTestData', {
	default: null,
})
const emit = defineEmits<{ renamed: [string] }>()

const errorPresenter = useApiErrorPresenter()
const { uniqueLocales } = useUniqueLocales()
const api = useMailingApi()

const localeCodes = [
	...new Set([
		...uniqueLocales.value.map((entry) => entry.code),
		...Object.keys(props.loaded.content.locales ?? {}),
	]),
]

const editor = createEditorState(
	props.loaded.content,
	locale.value ?? props.loaded.fallbackLocale,
	localeCodes,
	Date.now,
	props.loaded.variables ?? [],
)

function reportFailure(error: ReportedError): void {
	errorPresenter.presentError(error, { fallbackKey: 'error.500.description' })
}

const reads = useEditorReads(props.templateId)

const session = useEditorSession({
	editor,
	api,
	reads,
	templateId: props.templateId,
	loaded: props.loaded,
	unsavedTestData: unsavedTestData.value,
	onError: reportFailure,
})

const actions = useEditorActions({
	editor,
	session,
	api,
	reads,
	templateId: props.templateId,
	reload: props.reload,
	onError: reportFailure,
})

provideEditorContext({
	editor,
	session,
	actions,
	api,
	templateId: props.templateId,
})

useEditorShortcuts(editor, actions, session)
useEditorLeaveGuard(session)

watch(
	() => editor.locale,
	(code) => (locale.value = code),
)
watch(
	() => (session.isTestDataDirty ? session.state.testDataSource : null),
	(source) => (unsavedTestData.value = source),
)
watch(
	() => session.state.template.name,
	(name) => emit('renamed', name),
)

onMounted(() => void session.loadPerformance())
</script>

<template>
	<div
		class="flex h-full min-h-0 flex-1 flex-col bg-default"
		:inert="session.state.isLocked || undefined"
	>
		<MailingEditorToolbar />
		<MailingEditorNotice v-if="session.notice" :notice="session.notice" />
		<div class="grid min-h-0 flex-1 grid-cols-[250px_minmax(0,1fr)_310px]">
			<MailingEditorLeftPane class="col-start-1" />
			<MailingEditorCanvas class="col-start-2" />
			<MailingEditorInspector class="col-start-3" />
		</div>
	</div>
</template>
