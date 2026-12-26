import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: [
        'icon.svg',
        'icon-maskable.svg',
        'apple-touch-icon.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-192x192.png',
        'pwa-maskable-512x512.png',
        'shortcut-scan.png',
        'shortcut-events.png',
        'shortcut-graph.png',
        'badge-monochrome.png',
        'backgrounds/bg-ink-landscape.webp',
        'backgrounds/*.svg',
      ],
      manifest: {
        name: 'Connect',
        short_name: 'Connect',
        description: 'Zero-signup, offline-first peer-to-peer event networking pass with QR, NFC, custom event cards & graph.',
        theme_color: '#1D4ED8',
        background_color: '#F7F4EE',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-maskable-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
        shortcuts: [
          {
            name: 'Scan QR',
            short_name: 'Scan',
            description: 'Scan someone’s Connect QR code',
            url: '/?action=scan',
            icons: [{ src: '/shortcut-scan.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Events',
            short_name: 'Events',
            description: 'Manage events & event-specific cards',
            url: '/?action=events',
            icons: [{ src: '/shortcut-events.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Network Graph',
            short_name: 'Graph',
            description: 'Explore your Obsidian-style connection graph',
            url: '/?action=graph',
            icons: [{ src: '/shortcut-graph.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}', 'backgrounds/bg-ink-landscape.webp'],
        globIgnores: ['backgrounds/orig-*.webp', 'backgrounds/bg-dither-horizon.webp', 'backgrounds/bg-warm-wash.webp'],
        runtimeCaching: [
          {
            urlPattern: /\/backgrounds\/.+\.webp$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'connect-backgrounds-v1',
              expiration: {
                maxEntries: 12,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
            },
          },
        ],
      },
    }),
  ],
});
