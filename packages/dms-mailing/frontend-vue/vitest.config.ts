import { fileURLToPath } from 'node:url'
import { testTimeouts } from '@antelopejs/tooling-configs/vitest'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
	plugins: [vue()],
	resolve: {
		alias: {
			'#dms-layout': fileURLToPath(
				new URL(
					'../node_modules/@antelopejs/dms/frontend-vue/layers/dms-layout',
					import.meta.url,
				),
			),
			'virtual:dms-design/resolved': fileURLToPath(
				new URL('tests/fixtures/dms-design-resolved.ts', import.meta.url),
			),
			'virtual:dms-design': fileURLToPath(
				new URL('tests/fixtures/dms-design.ts', import.meta.url),
			),
		},
	},
	test: {
		...testTimeouts,
		projects: [
			{
				extends: true,
				test: {
					name: 'node',
					environment: 'node',
					include: ['tests/**/*.test.ts'],
					exclude: ['tests/**/*.dom.test.ts'],
					typecheck: {
						enabled: true,
						include: ['tests/**/*.test-d.ts'],
						tsconfig: 'tsconfig.typecheck.json',
					},
				},
			},
			{
				extends: true,
				test: {
					name: 'dom',
					environment: 'jsdom',
					include: ['tests/**/*.dom.test.ts'],
				},
			},
		],
	},
})
