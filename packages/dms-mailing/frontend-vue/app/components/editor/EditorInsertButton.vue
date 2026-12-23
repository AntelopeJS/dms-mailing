<script setup lang="ts">
interface Props {
	isEmpty?: boolean
	isOpen?: boolean
}

defineProps<Props>()

const KEY = 'dms_mailing.editor.canvas'

const { t } = useI18n()
</script>

<template>
	<UButton
		v-if="isEmpty"
		color="neutral"
		variant="link"
		block
		class="border-thin my-1 rounded-md border-dashed border-accented py-3 text-xs font-normal text-dimmed transition hover:border-(--ui-color-info-500) hover:text-(--ui-color-info-700)"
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
			class="rounded-pill absolute -top-1.5 left-1/2 grid size-5.5 -translate-x-1/2 place-items-center bg-(--ui-color-info-500) text-(--ui-bg) ring-4 ring-(--ui-bg) transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-focus-visible:ring-(--ui-color-info-200)"
			:class="isOpen ? 'opacity-100' : 'opacity-0'"
		>
			<UIcon name="i-ph-plus" class="size-3.5" />
		</span>
	</UButton>
</template>
