<script setup lang="ts">
import { ref } from 'vue'
import type { Block, BlockType } from '../../types/mailing'
import { useEditorContext } from '../../composables/useEditorContext'
import { useBlockContext } from '../../composables/useBlockContext'
import EditorInsertButton from './EditorInsertButton.vue'

interface Props {
	list: Block[]
	index: number
	isEmpty?: boolean
}

const props = defineProps<Props>()

const { editor } = useEditorContext()
const blockContext = useBlockContext()

const isOpen = ref(false)
/** Set by the first opening: until then the point is a button without a popover. */
const hasPicker = ref(false)

function openPicker(): void {
	hasPicker.value = true
	isOpen.value = true
}

function pick(type: BlockType): void {
	editor.insertInto(props.list, props.index, type, blockContext())
	isOpen.value = false
}
</script>

<template>
	<UPopover
		v-if="hasPicker"
		v-model:open="isOpen"
		:content="{ side: 'bottom', align: 'center' }"
	>
		<EditorInsertButton :is-empty="isEmpty" :is-open="isOpen" />
		<template #content>
			<MailingEditorBlockPicker @pick="pick" />
		</template>
	</UPopover>
	<EditorInsertButton
		v-else
		:is-empty="isEmpty"
		aria-haspopup="dialog"
		aria-expanded="false"
		data-state="closed"
		@click="openPicker()"
	/>
</template>
