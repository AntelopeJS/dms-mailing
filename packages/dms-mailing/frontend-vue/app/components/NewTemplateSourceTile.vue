<script setup lang="ts">
interface NewTemplateSourceTileProps {
	title: string
	subtitle: string
	isPicked: boolean
	/** No preview: the blank page's dashed placeholder. */
	isBlank?: boolean
	starterId?: string
	templateId?: string
}

const PREVIEW_WIDTH = 600
const PREVIEW_SCALE = 0.24
const PICKED = 'picked'

withDefaults(defineProps<NewTemplateSourceTileProps>(), {
	isBlank: false,
	starterId: undefined,
	templateId: undefined,
})

const emit = defineEmits<{ pick: [] }>()
</script>

<template>
	<DmsRadioRow
		:value="PICKED"
		:model-value="isPicked ? PICKED : undefined"
		class="min-w-0"
		@update:model-value="emit('pick')"
	>
		<template #media>
			<span
				v-if="isBlank"
				class="flex h-[72px] items-center justify-center rounded border border-dashed border-default text-dimmed"
			>
				<UIcon name="i-ph-plus" class="size-5" />
			</span>
			<span
				v-else
				class="pointer-events-none flex h-[72px] justify-center overflow-hidden rounded bg-elevated/40"
			>
				<MailingTemplatePreviewFrame
					:starter-id="starterId"
					:template-id="templateId"
					:width="PREVIEW_WIDTH"
					:scale="PREVIEW_SCALE"
					:label="title"
					lazy
					decorative
				/>
			</span>
		</template>
		<template #label>
			<span
				class="line-clamp-2 text-xs leading-snug font-medium [overflow-wrap:anywhere]"
				:title="title"
			>
				{{ title }}
			</span>
		</template>
		<template #description>
			<span class="text-2xs block truncate font-mono" :title="subtitle">
				{{ subtitle }}
			</span>
		</template>
	</DmsRadioRow>
</template>
