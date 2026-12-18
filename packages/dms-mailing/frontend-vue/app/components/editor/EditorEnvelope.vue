<script setup lang="ts">
import { computed } from 'vue'
import { useEditorContext } from '../../composables/useEditorContext'
import { SUBJECT_RECOMMENDED_LENGTH } from '../../utils/lifecycle'

const KEY = 'dms_mailing.editor.envelope'

const { t } = useI18n()
const { editor } = useEditorContext()

const subject = computed(() => editor.current?.subject ?? '')
const preheader = computed(() => editor.current?.preheader ?? '')
const isTooLong = computed(
	() => subject.value.length > SUBJECT_RECOMMENDED_LENGTH,
)

function openEnvelope(): void {
	editor.select(null)
	editor.rightTab = 'template'
}
</script>

<template>
	<div
		class="border-thin mb-3.5 grid grid-cols-[max-content_minmax(0,1fr)] overflow-hidden rounded-md border-default bg-default text-sm shadow-xs"
	>
		<UButton
			color="neutral"
			variant="ghost"
			class="col-span-2 grid min-h-9.5 w-full grid-cols-subgrid items-center gap-x-2.5 rounded-none px-3 py-0 text-left text-sm font-normal hover:bg-elevated/50"
			@click.stop="openEnvelope()"
		>
			<DmsEyebrowLabel
				:label="t(`${KEY}.subject`)"
				class="min-w-19.5 whitespace-nowrap"
			/>
			<span class="flex min-w-0 items-center gap-2.5">
				<MailingTokenText
					v-if="subject"
					:text="subject"
					class="min-w-0 truncate text-highlighted"
				/>
				<span v-else class="text-dimmed">{{ t(`${KEY}.subject_empty`) }}</span>
				<span
					class="text-2xs font-label ml-auto shrink-0"
					:class="isTooLong ? 'text-warning' : 'text-dimmed'"
					:title="
						t(`${KEY}.subject_length`, { max: SUBJECT_RECOMMENDED_LENGTH })
					"
				>
					{{ subject.length }} / {{ SUBJECT_RECOMMENDED_LENGTH }}
				</span>
			</span>
		</UButton>
		<UButton
			color="neutral"
			variant="ghost"
			class="border-t-thin col-span-2 grid min-h-9.5 w-full grid-cols-subgrid items-center gap-x-2.5 rounded-none border-default px-3 py-0 text-left text-sm font-normal hover:bg-elevated/50"
			@click.stop="openEnvelope()"
		>
			<DmsEyebrowLabel
				:label="t(`${KEY}.preheader`)"
				class="min-w-19.5 whitespace-nowrap"
			/>
			<span class="flex min-w-0 items-center">
				<MailingTokenText
					v-if="preheader"
					:text="preheader"
					class="min-w-0 truncate text-muted"
				/>
				<span v-else class="text-dimmed">
					{{ t(`${KEY}.preheader_empty`) }}
				</span>
			</span>
		</UButton>
	</div>
</template>
