import { defineConfig } from 'vite';
// Verse8 publishes `bun run build --base ./` → dist/index.html, so every asset path stays relative
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0, rollupOptions: { input: { index: 'index.html', town: 'town.html', stealth: 'stealth.html' } } },
  server: { host: true },
});
