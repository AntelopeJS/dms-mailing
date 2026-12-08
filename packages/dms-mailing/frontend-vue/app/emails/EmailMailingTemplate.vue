<script setup lang="ts">
import { emailStyles } from '#dms-layout/app/emails/components/index'
import MailingBlocks from './components/MailingBlocks.vue'
import type { ResolvedEmail } from '../types/mailing'

/**
 * The DMS e-mail frame, the page, the container and the card, without its
 * logo, heading and separator: the blocks carry the e-mail's own logo, title
 * and footer.
 */
interface Props {
	locale: string
	email: ResolvedEmail
}

const VIEWPORT = 'width=device-width, initial-scale=1'

defineProps<Props>()
</script>

<template>
	<EHtml :lang="locale">
		<EHead>
			<meta name="viewport" :content="VIEWPORT" />
			<title>{{ email.subject }}</title>
		</EHead>
		<EBody :style="emailStyles.main">
			<EPreview v-if="email.preheader">{{ email.preheader }}</EPreview>
			<EContainer :style="emailStyles.container">
				<ESection :style="emailStyles.card">
					<MailingBlocks :blocks="email.blocks" />
					<MailingBlocks :blocks="email.blocks" footer-only />
				</ESection>
			</EContainer>
		</EBody>
	</EHtml>
</template>
