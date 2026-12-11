import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Static, client-only build. `npm run serve` builds and serves it on the LAN for phones and TVs.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    // Installable, and usable offline once installed. The service worker precaches the app itself
    // (code, styles, fonts, icons: about 1 MB). The planet textures are 38 MB across all detail
    // levels, far more than any one device uses, so they are not precached: each is kept the first
    // time it is fetched, and a place you have visited works offline from then on.
    // The manifest is the static public/manifest.webmanifest.
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest,woff,woff2}'],
        globIgnores: ['textures/**', 'audio/**'],
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/textures/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'beyond-textures',
              expiration: { maxEntries: 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // the recorded handpan: kept the first time a handpan piece is chosen
            urlPattern: ({ url }) => url.pathname.includes('/audio/'),
            handler: 'CacheFirst',
            options: { cacheName: 'beyond-audio', cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  server: { host: '127.0.0.1', port: 5273 },
});
