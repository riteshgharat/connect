import fs from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};
const BUILD_DATE = new Date().toISOString().slice(0, 10);

function emitVersionJson() {
  return {
    name: 'emit-version-json',
    generateBundle(this: { emitFile: (file: { type: 'asset'; fileName: string; source: string }) => void }) {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version: pkg.version, builtAt: BUILD_DATE }, null, 2) + '\n',
      });
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(BUILD_DATE),
  },
  plugins: [
    react(),
    tailwindcss(),
    emitVersionJson(),
    VitePWA({
      registerType: 'prompt',
      // `globPatterns` below already includes all public icons, SVGs, share-target-sw.js,
      // and bg-01-ink-landscape.webp, so leave `includeAssets` empty to avoid duplicates in sw.js.
      includeAssets: [],
      manifest: {
        name: 'Connect',
        short_name: 'Connect',
        description: 'Zero-signup, offline-first peer-to-peer event networking pass with QR, NFC, custom event cards & graph.',
        theme_color: '#F7F4EE',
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
        file_handlers: [
          {
            action: '/?action=import-ics',
            accept: {
              'text/calendar': ['.ics'],
            },
          },
        ],
        share_target: {
          action: '/?action=import-ics',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            files: [
              {
                name: 'ics',
                accept: ['text/calendar', '.ics'],
              },
            ],
          },
        },
      },
      workbox: {
        importScripts: ['share-target-sw.js', 'bg-sw.js'],
        // Claim clients on first activation so offline reloads work on visit #1
        // while `registerType: 'prompt'` still holds updates until the user taps Update.
        clientsClaim: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^action$/, /^shared$/],
        globPatterns: [
          '**/*.{js,css,html,ico,png,svg,woff2}',
          'backgrounds/bg-01-ink-landscape.webp',
          'landing/*.webp',
        ],
        globIgnores: [
          'backgrounds/bg-02-indigo-check.webp',
          'backgrounds/bg-03-warm-wash.webp',
          'backgrounds/bg-04-dither-horizon.webp',
          'backgrounds/bg-05-stipple-nebula.webp',
          'backgrounds/bg-06-aurora-grain.webp',
          'backgrounds/bg-07-ascii-glow.webp',
        ],
        runtimeCaching: [
          {
            urlPattern: /\/backgrounds\/.+\.webp$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'connect-backgrounds-v1',
              cacheableResponse: { statuses: [0, 200] },
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
            },
          },
          {
            urlPattern: /\/landing\/.+\.webp$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'connect-landing-v1',
              cacheableResponse: { statuses: [0, 200] },
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'google-fonts-stylesheets',
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              cacheableResponse: { statuses: [0, 200] },
              expiration: {
                maxEntries: 30,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
        ],
      },
    }),
  ],
});
