<script setup lang="ts">
import { computed, inject } from 'vue'
import type { FooterBlock } from '../../types/mailing'
import { TOKEN_DATA_KEY } from '../../utils/tokens'
import {
	FOOTER_LABEL_KEYS,
	FOOTER_LINK_PATHS,
	hasSystemUrl,
} from '../../utils/system-variables'

interface Props {
	block: FooterBlock
}

interface FooterLink {
	key: string
	label: string
	path: string
	/** Data mode carries the URL: the link looks as the recipient sees it. */
	hasUrl: boolean
}

const props = defineProps<Props>()

const KEY = 'dms_mailing.editor.footer'
const LINK_SEPARATOR = ' · '

const { t } = useI18n()
const data = inject(TOKEN_DATA_KEY, null)

const links = computed<FooterLink[]>(() =>
	FOOTER_LABEL_KEYS.filter((key) => props.block[key].trim()).map((key) => ({
		key,
		label: props.block[key],
		path: FOOTER_LINK_PATHS[key],
		hasUrl: hasSystemUrl(data?.value, FOOTER_LINK_PATHS[key]),
	})),
)
const isEmpty = computed(() => !props.block.text.trim() && !links.value.length)
const hasPendingUrl = computed(() => links.value.some((link) => !link.hasUrl))
</script>

<template>
	<div
		class="border-t-thin mt-6 border-default pt-4 text-center text-xs leading-relaxed text-dimmed"
	>
		<p v-if="isEmpty" class="text-dimmed italic">
			{{ t(`${KEY}.empty`) }}
		</p>
		<MailingTokenText v-else :text="block.text" />
		<p v-if="links.length" class="mt-1">
			<template v-for="(link, index) in links" :key="link.key">
				<template v-if="index > 0">{{ LINK_SEPARATOR }}</template>
				<span
					class="underline"
					:class="link.hasUrl ? '' : 'text-dimmed/70 decoration-dotted'"
					:title="
						link.hasUrl
							? undefined
							: t(`${KEY}.url_at_send`, { path: link.path })
					"
				>
					<MailingTokenText :text="link.label" />
				</span>
			</template>
		</p>
		<p v-if="hasPendingUrl" class="text-3xs mt-0.5 text-dimmed italic">
			{{ t(`${KEY}.url_at_send_hint`) }}
		</p>
	</div>
</template>
