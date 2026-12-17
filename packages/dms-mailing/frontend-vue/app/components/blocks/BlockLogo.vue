<script setup lang="ts">
import { computed } from 'vue'
import type { LogoBlock, TextAlign } from '../../types/mailing'
import { useEmailLogo } from '../../composables/useEmailLogo'

interface Props {
	block: LogoBlock
}

const props = defineProps<Props>()

const JUSTIFY: Record<TextAlign, string> = {
	left: 'justify-start',
	center: 'justify-center',
	right: 'justify-end',
}
const AUTO_WIDTH = 'auto'

const { t } = useI18n()
const logoOf = useEmailLogo()

/** The paper is white, so `auto` draws the light logo: the dark one never applies. */
const src = computed(() => logoOf(props.block).src)
const imageStyle = computed(() =>
	props.block.width === AUTO_WIDTH
		? undefined
		: { width: `${props.block.width}px`, maxWidth: '100%', height: 'auto' },
)
</script>

<template>
	<div class="mb-8 flex" :class="JUSTIFY[block.align]">
		<img
			v-if="src"
			:src="src"
			alt=""
			class="block"
			:class="{ 'h-15': block.width === AUTO_WIDTH }"
			:style="imageStyle"
		/>
		<div
			v-else
			class="flex items-center gap-2 rounded-lg border-thin border-dashed border-default px-3 py-2 text-xs text-muted"
		>
			<UIcon name="i-ph-warning" class="size-3.5 shrink-0" />
			<span>{{ t('dms_mailing.editor.logo.missing') }}</span>
		</div>
	</div>
</template>
