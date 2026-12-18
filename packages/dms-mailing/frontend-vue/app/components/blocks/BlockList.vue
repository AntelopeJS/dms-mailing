<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import { computed, inject } from 'vue'
import type { ListBlock } from '../../types/mailing'
import { jsonText } from '../../utils/guards'
import type { JsonValue } from '../../utils/guards'
import { readPath } from '../../utils/paths'
import { TOKEN_DATA_KEY } from '../../utils/tokens'

interface Props {
	block: ListBlock
}

interface PreviewRow {
	label: string
	value: string
	/** No test data: the row shows the paths as variable chips. */
	isToken: boolean
}

const PLACEHOLDER_ROWS = 2
const TOKEN_OPEN = '{{'
const TOKEN_CLOSE = '}}'
const COLUMNS: TableColumn<PreviewRow>[] = [
	{ accessorKey: 'label', meta: { class: { td: 'text-toned' } } },
	{
		accessorKey: 'value',
		meta: { class: { td: 'text-right font-medium text-highlighted' } },
	},
]
const TABLE_UI = {
	base: 'w-full text-sm',
	thead: 'hidden',
	tbody: 'divide-muted',
	td: 'h-auto px-0 py-2 text-sm whitespace-normal first:ps-0 last:pe-0',
	empty: 'hidden',
}

const props = defineProps<Props>()
const data = inject(TOKEN_DATA_KEY, null)

const cell = (row: JsonValue, path: string): string => {
	const value = readPath(row, path)
	return value === undefined || value === null ? '' : jsonText(value)
}

const token = (path: string): string => `${TOKEN_OPEN}${path}${TOKEN_CLOSE}`

const rows = computed<PreviewRow[]>(() => {
	if (!data?.value) {
		const placeholder: PreviewRow = {
			label: token(props.block.labelPath),
			value: token(props.block.valuePath),
			isToken: true,
		}
		return Array.from({ length: PLACEHOLDER_ROWS }, () => placeholder)
	}
	const source = readPath(data.value, props.block.source)
	if (!Array.isArray(source)) return []
	return source.map((row) => ({
		label: cell(row, props.block.labelPath),
		value: cell(row, props.block.valuePath),
		isToken: false,
	}))
})
</script>

<template>
	<div class="mb-4">
		<UTable :data="rows" :columns="COLUMNS" :ui="TABLE_UI">
			<template #label-cell="{ row }">
				<MailingTokenText
					v-if="row.original.isToken"
					:text="row.original.label"
				/>
				<template v-else>{{ row.original.label }}</template>
			</template>
			<template #value-cell="{ row }">
				<MailingTokenText
					v-if="row.original.isToken"
					:text="row.original.value"
				/>
				<template v-else>{{ row.original.value }}</template>
			</template>
		</UTable>
		<p class="text-3xs font-label mt-1 text-toned">#each {{ block.source }}</p>
	</div>
</template>
