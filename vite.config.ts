import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [react(), VitePWA({
    registerType: 'prompt',
    includeAssets: ['icon.svg', 'icon-180.png'],
    manifest: {
      name: 'あるいろ - 散歩の地図', short_name: 'あるいろ', lang: 'ja', description: '歩いた場所が地図の上で色づいていく散歩記録アプリ',
      display: 'standalone', orientation: 'portrait', start_url: './', scope: './', background_color: '#fff1f5', theme_color: '#fff1f5',
      icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    },
    workbox: {
      globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      // 一度見た地図は、電波のない場所でも表示できるように端末に残す
      maximumFileSizeToCacheInBytes: 4_000_000,
      globIgnores: ['towns/**'],
      runtimeCaching: [{
        urlPattern: ({ url }) => /\/towns\/[\w]+\.json$/.test(url.pathname),
        handler: 'StaleWhileRevalidate', options: { cacheName: 'towns' },
      }, {
        // 地図データの目次は定期的に新しくなるため、通信できるときは取り直す
        urlPattern: ({ url }) => url.hostname === 'tiles.openfreemap.org' && url.pathname === '/planet',
        handler: 'NetworkFirst', options: { cacheName: 'map-index', networkTimeoutSeconds: 5 },
      }, {
        urlPattern: ({ url }) => !url.search && /(^|\.)(tiles\.openfreemap\.org|cyberjapandata\.gsi\.go\.jp|tile\.openstreetmap\.org)$/.test(url.hostname),
        handler: 'CacheFirst',
        options: { cacheName: 'map-tiles', expiration: { maxEntries: 2000, maxAgeSeconds: 30 * 86400, purgeOnQuotaError: true }, cacheableResponse: { statuses: [200] } },
      }],
    },
  })],
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
