import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Circled',
        short_name: 'Circled',
        description: 'Break 100, then 90, then 80, with a plan that fits your week.',
        theme_color: '#1f4d36',
        background_color: '#f4eedf',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          // The same design shrunk into the middle, for Android's round and squircle crops.
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // woff2: the bundled fonts, so the app looks the same offline.
        // task and wasm: the pose model and MediaPipe's engine, so Deep analysis runs offline (spec 3).
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2,task,wasm}'],
        // The MediaPipe engine is 14.8 MB; Workbox skips anything over 2 MB by default.
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        navigateFallback: '/index.html',
      },
    }),
  ],
})
