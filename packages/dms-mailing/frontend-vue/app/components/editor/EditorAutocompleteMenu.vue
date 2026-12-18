<script setup lang="ts">
import type { PathSuggestion } from '../../utils/autocomplete'

interface Props {
	items: PathSuggestion[]
	highlighted: number
}

defineProps<Props>()
const emit = defineEmits<{ choose: [PathSuggestion]; hover: [number] }>()

const KEY = 'dms_mailing.editor.autocomplete'

const { t } = useI18n()

function trailOf(item: PathSuggestion): string {
	if (item.status === 'declared') return item.type ?? ''
	return t(`${KEY}.${item.status}`)
}
</script>

<template>
	<div
		role="listbox"
		class="border-thin absolute inset-x-0 top-full z-30 mt-1 flex flex-col rounded-md border-default bg-default p-1 shadow-lg"
	>
		<UButton
			v-for="(item, index) in items"
			:key="item.path"
			color="neutral"
			variant="ghost"
			role="option"
			:aria-selected="index === highlighted"
			class="flex h-7 items-center gap-2 rounded px-2 text-left font-normal"
			:class="index === highlighted ? 'bg-elevated' : 'hover:bg-transparent'"
			@mousedown.prevent="emit('choose', item)"
			@mouseenter="emit('hover', index)"
		>
			<UIcon name="i-ph-brackets-curly" class="size-3.5 shrink-0 text-dimmed" />
			<code class="min-w-0 flex-1 truncate font-mono text-xs text-highlighted">
				{{ item.path }}
			</code>
			<span
				class="text-2xs font-label"
				:class="item.status === 'undeclared' ? 'text-warning' : 'text-dimmed'"
			>
				{{ trailOf(item) }}
			</span>
		</UButton>
	</div>
</template>
