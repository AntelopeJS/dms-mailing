<script setup lang="ts">
import { computed } from 'vue'
import { emailStyles } from '#dms-layout/app/emails/components/index'
import MailingTextLines from './MailingTextLines.vue'
import { useEmailLogo } from '../../composables/useEmailLogo'
import type {
	ResolvedBlock,
	ResolvedButton,
	ResolvedFooter,
	ResolvedHeading,
	ResolvedLogo,
	ResolvedParagraph,
	TextAlign,
} from '../../types/mailing'

interface FooterLink {
	label: string
	href: string
}

const FOOTER_TYPE = 'footer'
const FOOTER_LINK_SEPARATOR = ' · '
const DARK_SCHEME_MEDIA = '(prefers-color-scheme: dark)'
const LOGO_AUTO_WIDTH = 'auto'
const LOGO_MARGINS: Record<TextAlign, string> = {
	left: '0 auto 0 0',
	center: '0 auto',
	right: '0 0 0 auto',
}

/** Long words (a URL, a reference) wrap instead of widening the e-mail. */
const wrap = { overflowWrap: 'anywhere', wordBreak: 'break-word' }
const blockSpacing = { margin: '0 0 16px' }
const textStyle = { ...emailStyles.text, ...wrap }
const heroStyle = {
	display: 'block',
	width: '100%',
	borderRadius: '8px',
	margin: '0 0 20px',
}
const cellStyle = { ...textStyle, margin: '0' }
const valueCellStyle = { ...cellStyle, textAlign: 'right' as const }
const totalStyle = { ...cellStyle, fontWeight: '600' }
const totalValueStyle = { ...valueCellStyle, fontWeight: '600' }
const codeStyle = { ...emailStyles.otp.code, ...wrap }
const dividerStyle = { border: '0', ...emailStyles.divider }
const footerStyle = { ...emailStyles.footer, ...wrap }
const footerLinkStyle = {
	color: emailStyles.footer.color,
	textDecoration: 'underline',
}

interface Props {
	blocks: ResolvedBlock[]
	footerOnly?: boolean
}

const props = defineProps<Props>()
const logoOf = useEmailLogo()

/**
 * The logo as the DMS frame drew it: 60 px tall, centred. Another alignment
 * moves only the margin; a width in pixels sets it and keeps the ratio.
 */
function logoImageStyle(block: ResolvedLogo) {
	const margin = LOGO_MARGINS[block.align]
	if (block.width === LOGO_AUTO_WIDTH)
		return block.align === 'center'
			? emailStyles.logoImage
			: { ...emailStyles.logoImage, margin }
	return {
		width: `${block.width}px`,
		maxWidth: '100%',
		height: 'auto',
		display: 'block',
		margin,
	}
}

/** A footer with neither text nor link would draw a lone divider. */
const isEmptyFooter = (block: ResolvedBlock): boolean =>
	block.type === FOOTER_TYPE && !block.text.trim() && !footerLinks(block).length

const visibleBlocks = computed(() =>
	props.blocks
		.filter((block) =>
			props.footerOnly
				? block.type === FOOTER_TYPE
				: block.type !== FOOTER_TYPE,
		)
		.filter((block) => !isEmptyFooter(block)),
)

const headingStyle = (block: ResolvedHeading) => ({
	...emailStyles.heading,
	...wrap,
	textAlign: block.align,
	fontSize: `${block.size}px`,
})

const paragraphStyle = (block: ResolvedParagraph) => ({
	...textStyle,
	textAlign: block.align,
})

const buttonRowStyle = (block: ResolvedButton) => ({
	...emailStyles.buttonContainer,
	textAlign: block.align,
})

function footerLinks(block: ResolvedFooter): FooterLink[] {
	return [
		{ label: block.unsubscribeLabel, href: block.unsubscribeUrl },
		{ label: block.preferencesLabel, href: block.preferencesUrl },
	].filter((link) => link.href && link.label.trim())
}
</script>

<template>
	<template v-for="block in visibleBlocks" :key="block.id">
		<template v-if="block.type === 'logo'">
			<ESection v-if="logoOf(block).src" :style="emailStyles.logo">
				<picture v-if="logoOf(block).darkSrc">
					<source :media="DARK_SCHEME_MEDIA" :srcset="logoOf(block).darkSrc" />
					<EImg
						:src="logoOf(block).src"
						alt=""
						:style="logoImageStyle(block)"
					/>
				</picture>
				<EImg
					v-else
					:src="logoOf(block).src"
					alt=""
					:style="logoImageStyle(block)"
				/>
			</ESection>
		</template>

		<EImg
			v-else-if="block.type === 'hero' && block.imageUrl"
			:src="block.imageUrl"
			:alt="block.alt"
			:style="heroStyle"
		/>

		<EHeading
			v-else-if="block.type === 'heading'"
			as="h1"
			:style="headingStyle(block)"
		>
			<MailingTextLines :text="block.text" />
		</EHeading>

		<EText
			v-else-if="block.type === 'paragraph'"
			:style="paragraphStyle(block)"
		>
			<MailingTextLines :text="block.text" />
		</EText>

		<ESection v-else-if="block.type === 'code'" :style="emailStyles.otp.box">
			<EText :style="codeStyle">{{ block.text }}</EText>
		</ESection>

		<ESection v-else-if="block.type === 'list'" :style="blockSpacing">
			<ERow v-for="(row, index) in block.rows" :key="index">
				<EColumn>
					<EText :style="cellStyle">{{ row.label }}</EText>
				</EColumn>
				<EColumn align="right">
					<EText :style="valueCellStyle">{{ row.value }}</EText>
				</EColumn>
			</ERow>
		</ESection>

		<ESection v-else-if="block.type === 'total'" :style="blockSpacing">
			<ERow>
				<EColumn>
					<EText :style="totalStyle">{{ block.label }}</EText>
				</EColumn>
				<EColumn align="right">
					<EText :style="totalValueStyle">{{ block.value }}</EText>
				</EColumn>
			</ERow>
		</ESection>

		<ESection
			v-else-if="block.type === 'button' && block.href"
			:style="buttonRowStyle(block)"
		>
			<EButton :href="block.href" :style="emailStyles.button">
				{{ block.text }}
			</EButton>
		</ESection>

		<EHr v-else-if="block.type === 'divider'" :style="dividerStyle" />

		<template v-else-if="block.type === 'footer'">
			<EHr :style="dividerStyle" />
			<EText :style="footerStyle">
				<MailingTextLines :text="block.text" />
				<template v-if="footerLinks(block).length">
					<br />
					<template
						v-for="(link, index) in footerLinks(block)"
						:key="link.href"
					>
						<template v-if="index > 0">{{ FOOTER_LINK_SEPARATOR }}</template>
						<ELink :href="link.href" :style="footerLinkStyle">
							{{ link.label }}
						</ELink>
					</template>
				</template>
			</EText>
		</template>
	</template>
</template>
