<script setup lang="ts">
import type { CodeBlock } from '../../types/mailing'

interface Props {
	block: CodeBlock
}

defineProps<Props>()
</script>

<template>
	<div
		class="mb-4 rounded-lg border border-dashed border-accented py-5 text-center font-mono text-2xl tracking-widest text-highlighted"
	>
		<MailingTokenText :text="block.text" />
	</div>
</template>
