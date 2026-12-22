import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const base = env?.GITHUB_ACTIONS && !env?.CAPACITOR_BUILD ? '/gym-tracker/' : '/';

export default defineConfig({
	base,
	build: {
		rollupOptions: {
			output: {
				manualChunks: { cloud: ['@supabase/supabase-js'], storage: ['dexie'], validation: ['zod'], react: ['react', 'react-dom'] },
			},
		},
	},
	plugins: [
		react(),
		tailwindcss(),
		VitePWA({
			registerType: 'autoUpdate',
			includeAssets: [
				'icons/icon.svg',
				'icons/icon-192.png',
				'icons/icon-512.png',
				'icons/icon-maskable-512.png',
			],
			manifest: {
				name: 'IronLog — Gym Workout Tracker',
				short_name: 'IronLog',
				description:
					'Offline-first personal gym workout tracker with smart rest timer and low-token AI bridge.',
				start_url: base,
				scope: base,
				display: 'standalone',
				orientation: 'portrait',
				theme_color: '#09090b',
				background_color: '#09090b',
				icons: [
					{
						src: 'icons/icon-192.png',
						sizes: '192x192',
						type: 'image/png',
					},
					{
						src: 'icons/icon-512.png',
						sizes: '512x512',
						type: 'image/png',
					},
					{
						src: 'icons/icon-maskable-512.png',
						sizes: '512x512',
						type: 'image/png',
						purpose: 'maskable',
					},
					{
						src: 'icons/icon.svg',
						sizes: 'any',
						type: 'image/svg+xml',
					},
				],
			},
			workbox: {
				globPatterns: ['**/*.{js,css,html,ico,jpg,png,svg,woff2}'],
				navigateFallback: 'index.html',
				cleanupOutdatedCaches: true,
			},
		}),
	],
});
