<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Block, TextAlign } from '../../types/mailing'
import { useEditorContext } from '../../composables/useEditorContext'
import { fieldsFor, isFieldValueValid } from '../../utils/blocks'
import type { BlockField } from '../../utils/blocks'
import { stringFields } from '../../utils/blocks/strings'

interface Props {
	block: Block
}

const props = defineProps<Props>()

const MIN_SIZE = 12
const MAX_SIZE = 48
const SETTINGS_KEY = 'dms_mailing.editor.block_settings'
const ALIGNMENTS: TextAlign[] = ['left', 'center', 'right']
const ALIGN_ICONS: Record<TextAlign, string> = {
	left: 'i-ph-text-align-left',
	center: 'i-ph-text-align-center',
	right: 'i-ph-text-align-right',
}
const TOKEN_KINDS = ['tokens', 'token']
const MIN_LOGO_WIDTH = 40
const MAX_LOGO_WIDTH = 520
const DEFAULT_LOGO_WIDTH = 200
const AUTO_WIDTH = 'auto'
const CUSTOM_WIDTH = 'custom'
const LOGO_CHOICES = new Map([
	['format', ['full', 'collapsed']],
	['variant', ['light', 'dark', 'auto']],
])
const CHOICE_KINDS = [...LOGO_CHOICES.keys()]

const { t } = useI18n()
const { editor, session } = useEditorContext()

const fields = computed(() => fieldsFor(props.block.type))
const rejected = ref<Record<string, string>>({})
const strings = computed(() => stringFields(props.block))
const size = computed(() =>
	props.block.type === 'heading' ? props.block.size : MIN_SIZE,
)
const pathItems = computed(() =>
	[
		...new Set([
			...editor.variables.map((variable) => variable.path),
			...session.detected,
		]),
	].sort(),
)

const alignItems = ALIGNMENTS.map((value) => ({
	value,
	label: '',
	icon: ALIGN_ICONS[value],
}))

const isAutoWidth = computed(
	() => props.block.type === 'logo' && props.block.width === AUTO_WIDTH,
)
const logoWidth = computed(() => {
	const { block } = props
	if (block.type !== 'logo' || block.width === AUTO_WIDTH)
		return DEFAULT_LOGO_WIDTH
	return block.width
})
const widthItems = computed(() =>
	[AUTO_WIDTH, CUSTOM_WIDTH].map((value) => ({
		value,
		label: t(`${SETTINGS_KEY}.width_${value}`),
	})),
)

/** The options of a logo choice (`format`, `variant`), each named in the user's language. */
function choiceItems(kind: string) {
	return (LOGO_CHOICES.get(kind) ?? []).map((value) => ({
		value,
		label: t(`${SETTINGS_KEY}.${kind}_${value}`),
	}))
}

function setWidthMode(mode: string | number | undefined): void {
	patch('width', mode === CUSTOM_WIDTH ? DEFAULT_LOGO_WIDTH : AUTO_WIDTH)
}

watch(
	() => props.block.id,
	() => (rejected.value = {}),
)

function text(key: string): string {
	return (
		(Object.hasOwn(rejected.value, key) ? rejected.value[key] : undefined) ??
		strings.value.get(key) ??
		''
	)
}

function errorOf(field: BlockField): string | undefined {
	return Object.hasOwn(rejected.value, field.key)
		? t('dms_mailing.editor.fields.required')
		: undefined
}

function patch(key: string, value: string | number | undefined): void {
	editor.updateBlock(props.block.id, { [key]: value })
}

function patchChecked(
	field: BlockField,
	value: string | number | null | undefined,
): void {
	const typed = String(value ?? '')
	if (!isFieldValueValid(field, typed)) {
		rejected.value = { ...rejected.value, [field.key]: typed }
		return
	}
	rejected.value = Object.fromEntries(
		Object.entries(rejected.value).filter(([key]) => key !== field.key),
	)
	patch(field.key, typed)
}
</script>

<template>
	<div class="flex flex-col gap-4">
		<UFormField
			v-for="field in fields"
			:key="field.key"
			:label="t(field.label)"
			:required="field.isRequired"
			:error="errorOf(field)"
			size="sm"
		>
			<MailingEditorTokenField
				v-if="TOKEN_KINDS.includes(field.kind)"
				:model-value="text(field.key)"
				:is-multiline="field.kind === 'tokens'"
				@update:model-value="patch(field.key, $event)"
			/>
			<DmsSegmentedControl
				v-else-if="field.kind === 'align'"
				:model-value="text(field.key) || ALIGNMENTS[0]"
				:items="alignItems"
				size="xs"
				block
				:aria-label="t(field.label)"
				@update:model-value="patch(field.key, $event)"
			/>
			<DmsSegmentedControl
				v-else-if="CHOICE_KINDS.includes(field.kind)"
				:model-value="text(field.key)"
				:items="choiceItems(field.kind)"
				size="xs"
				block
				:aria-label="t(field.label)"
				@update:model-value="patch(field.key, $event)"
			/>
			<div v-else-if="field.kind === 'width'" class="flex flex-col gap-3">
				<DmsSegmentedControl
					:model-value="isAutoWidth ? AUTO_WIDTH : CUSTOM_WIDTH"
					:items="widthItems"
					size="xs"
					block
					:aria-label="t(field.label)"
					@update:model-value="setWidthMode"
				/>
				<div v-if="!isAutoWidth" class="flex items-center gap-3">
					<USlider
						:model-value="logoWidth"
						:min="MIN_LOGO_WIDTH"
						:max="MAX_LOGO_WIDTH"
						class="flex-1"
						:aria-label="t(field.label)"
						@update:model-value="patch(field.key, $event)"
					/>
					<span class="text-2xs font-label w-12 text-right text-dimmed">
						{{ logoWidth }} px
					</span>
				</div>
			</div>
			<div v-else-if="field.kind === 'size'" class="flex items-center gap-3">
				<USlider
					:model-value="size"
					:min="MIN_SIZE"
					:max="MAX_SIZE"
					class="flex-1"
					@update:model-value="patch(field.key, $event)"
				/>
				<span class="text-2xs font-label w-10 text-right text-dimmed">
					{{ size }} px
				</span>
			</div>
			<USelectMenu
				v-else-if="field.kind === 'path'"
				:model-value="text(field.key)"
				:items="pathItems"
				create-item
				class="font-label w-full"
				icon="i-ph-brackets-curly"
				@update:model-value="patchChecked(field, $event)"
				@create="patchChecked(field, $event)"
			/>
			<UInput
				v-else
				:model-value="text(field.key)"
				class="w-full"
				@update:model-value="patchChecked(field, $event)"
			/>
			<template v-if="field.help || TOKEN_KINDS.includes(field.kind)" #help>
				{{
					field.help
						? t(`${SETTINGS_KEY}.${field.help}`)
						: t('dms_mailing.editor.autocomplete.hint')
				}}
			</template>
		</UFormField>
	</div>
</template>
