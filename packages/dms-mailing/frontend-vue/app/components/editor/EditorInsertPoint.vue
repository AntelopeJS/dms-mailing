<script setup lang="ts">
import { ref } from 'vue'
import type { Block, BlockType } from '../../types/mailing'
import { useEditorContext } from '../../composables/useEditorContext'
import { useBlockContext } from '../../composables/useBlockContext'

interface Props {
	list: Block[]
	index: number
	isEmpty?: boolean
}

const props = defineProps<Props>()

const KEY = 'dms_mailing.editor.canvas'

const { t } = useI18n()
const { editor } = useEditorContext()
const blockContext = useBlockContext()

const isOpen = ref(false)

function pick(type: BlockType): void {
	editor.insertInto(props.list, props.index, type, blockContext())
	isOpen.value = false
}
</script>

<template>
	<UPopover
		v-model:open="isOpen"
		:content="{ side: 'bottom', align: 'center' }"
	>
		<UButton
			v-if="isEmpty"
			color="neutral"
			variant="link"
			block
			class="my-1 h-auto rounded-md border border-dashed border-accented py-3 text-xs font-normal text-dimmed transition hover:border-(--ui-color-info-500) hover:text-(--ui-color-info-700)"
			@click.stop
		>
			+ {{ t(`${KEY}.add_here`) }}
		</UButton>
		<UButton
			v-else
			color="neutral"
			variant="link"
			class="group relative -mx-2 block h-2.5 w-[calc(100%+1rem)] cursor-pointer rounded-none p-0 outline-none"
			:aria-label="t(`${KEY}.insert`)"
			@click.stop
		>
			<span
				class="absolute inset-x-0 top-1 h-0.5 rounded bg-(--ui-color-info-500) transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
				:class="isOpen ? 'opacity-100' : 'opacity-0'"
			/>
			<span
				class="absolute -top-1.5 left-1/2 grid size-[22px] -translate-x-1/2 place-items-center rounded-full bg-(--ui-color-info-500) text-(--ui-bg) ring-4 ring-(--ui-bg) transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-focus-visible:ring-(--ui-color-info-200)"
				:class="isOpen ? 'opacity-100' : 'opacity-0'"
			>
				<UIcon name="i-ph-plus" class="size-3.5" />
			</span>
		</UButton>
		<template #content>
			<MailingEditorBlockPicker @pick="pick" />
		</template>
	</UPopover>
</template>
