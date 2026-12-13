
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),

    VitePWA({
      registerType: 'prompt',
      injectRegister: 'auto',

      includeAssets: [
        'favicon.ico',
        'favicon.png',
        'apple-touch-icon.png',
      ],

      manifest: {
        name: 'Наши дела',
        short_name: 'Наши дела',
        description: 'Личный семейный список дел для двоих',

        theme_color: '#f7f7f2',
        background_color: '#f7f7f2',

        display: 'standalone',
        orientation: 'portrait',

        scope: '/family-tasks/',
        start_url: '/family-tasks/',

        icons: [
          {
            src: 'icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },

      workbox: {
        navigateFallback: 'index.html',
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        globPatterns: [
          '**/*.{js,css,html,ico,png,svg,webp,woff2}',
        ],
      },
    }),
  ],

  // GitHub Pages публикует проект в подпапке.
  base: '/family-tasks/',
})
