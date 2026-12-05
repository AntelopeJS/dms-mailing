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

withDefaults(defineProps<NewTemplateSourceTileProps>(), {
	isBlank: false,
	starterId: undefined,
	templateId: undefined,
})

const emit = defineEmits<{ pick: [] }>()
</script>

<template>
	<button
		type="button"
		role="radio"
		:aria-checked="isPicked"
		class="flex min-w-0 flex-col gap-1.5 rounded-lg border p-2 text-left transition-colors"
		:class="
			isPicked
				? 'border-primary ring-2 ring-primary/30'
				: 'border-default hover:border-accented'
		"
		@click="emit('pick')"
	>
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
		<span
			class="line-clamp-2 text-[12.5px] leading-snug font-medium [overflow-wrap:anywhere] text-highlighted"
			:title="title"
		>
			{{ title }}
		</span>
		<span
			class="mt-auto truncate font-mono text-[11px] text-dimmed"
			:title="subtitle"
		>
			{{ subtitle }}
		</span>
	</button>
</template>
