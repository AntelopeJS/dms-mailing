<script setup lang="ts">
import { computed } from 'vue'
import { useEditorContext } from '../../composables/useEditorContext'
import { pickLocale } from '../../utils/locales'

const SEPARATOR = ' · '

const { t } = useI18n()
const { editor, session } = useEditorContext()

const missing = computed(() => new Set(editor.missingLocales))

/** Why a locale the template lacks still renders: the one it falls back to. */
function missingNote(code: string): string | undefined {
	if (!missing.value.has(code)) return undefined
	const present = Object.keys(editor.content.locales)
	const fallback = pickLocale(present, code, session.state.fallbackLocale)
	return t('dms_mailing.editor.toolbar.locale_missing', {
		fallback: fallback.toUpperCase(),
	})
}

const items = computed(() =>
	editor.locales.map((code) => {
		const label = code.toUpperCase()
		const note = missingNote(code)
		return {
			value: code,
			label,
			ariaLabel: note === undefined ? undefined : `${label}${SEPARATOR}${note}`,
		}
	}),
)
</script>

<template>
	<DmsSegmentedControl
		:model-value="editor.locale"
		:items="items"
		:aria-label="t('dms_mailing.editor.toolbar.locale')"
		size="xs"
		variant="mono"
		class="shrink-0"
		@update:model-value="(code) => editor.setLocale(String(code))"
	>
		<template #leading="{ item }">
			<span
				class="size-1.5 rounded-full"
				:class="
					missing.has(String(item.value))
						? 'ring-1 ring-warning ring-inset'
						: 'bg-success'
				"
				:title="missingNote(String(item.value))"
				aria-hidden="true"
			/>
		</template>
	</DmsSegmentedControl>
</template>
