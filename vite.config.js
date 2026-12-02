import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import svgr from 'vite-plugin-svgr';
import { VitePWA } from 'vite-plugin-pwa';
import { Http } from '@mui/icons-material';

/* eslint-disable no-template-curly-in-string */
export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), '');

	return {
		server: {
			port: 3000,
			// Evita que Vite "salte" a otro puerto si el 3000 está ocupado
			// (nginx espera exactamente el 3000)
			strictPort: true,
			fs: {
				strict: true,
				deny: ['.env', '.env.*', '*.{crt,pem}', 'Dockerfile', 'docker-compose.yml'],
			},
			proxy: {
				// Destinos parametrizables por variables de entorno para Docker
				// (TRACCAR_WS_URL / TRACCAR_API_URL / MODULO_URL).
				// Por defecto se mantiene el comportamiento actual del VPS.
				'/api/socket': {
					target: process.env.TRACCAR_WS_URL || 'ws://localhost:8082',
					ws: true,
				},
				'/api': process.env.TRACCAR_API_URL || 'http://localhost:8082',
				'/modulo': {
					target: process.env.MODULO_URL || 'http://localhost:8080',
					changeOrigin: true,
					headers: {
						'Content-Type': 'application/json',
						'access_token': 'a1b2cd3d4ee2023'
					}
				}
			},
		},
		preview: {
			port: 3000,
			strictPort: true,
			host: '0.0.0.0',
		},
		build: {
			outDir: 'build',
			chunkSizeWarningLimit: 1500,
			rollupOptions: {
				output: {
					manualChunks(id) {
						if (!id.includes('node_modules')) return undefined;
						if (id.includes('maplibre-gl') || id.includes('@mapbox')) return 'vendor-map';
						if (id.includes('/xlsx/') || id.includes('\\xlsx\\')) return 'vendor-xlsx';
						if (id.includes('recharts') || id.includes('d3-')) return 'vendor-charts';
						if (id.includes('@mui') || id.includes('@emotion')) return 'vendor-mui';
						if (
							id.includes('/react/') || id.includes('\\react\\')
							|| id.includes('react-dom')
							|| id.includes('react-router')
							|| id.includes('react-redux')
							|| id.includes('@reduxjs')
							|| id.includes('/redux/') || id.includes('\\redux\\')
						) {
							return 'vendor-react';
						}
						return 'vendor-misc';
					},
				},
			},
		},
		define: {
			'process.env': JSON.stringify(env),
			'import.meta.env.VITE_APP_VERSION': JSON.stringify(process.env.npm_package_version || '6.16'),
		},
		plugins: [
			svgr(),
			react(),
			VitePWA({
				registerType: 'autoUpdate',
				devOptions: {
					enabled: false,
				},
				workbox: {
					maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
					navigateFallbackDenylist: [/^\/api/, /^\/modulo/, /^\/manual\.html/],
				},
				manifest: {
					short_name: 'Geozoone',
					name: 'Geozoone GPS Tracking System',
					theme_color: '#282833',
					icons: [
						{
							src: 'pwa-64x64.png',
							sizes: '64x64',
							type: 'image/png',
						},
						{
							src: 'pwa-192x192.png',
							sizes: '192x192',
							type: 'image/png',
						},
						{
							src: 'pwa-512x512.png',
							sizes: '512x512',
							type: 'image/png',
							purpose: 'any maskable',
						},
					],
				},
			}),
		],
	}
});
