import { defineConfig } from 'vite';
// Verse8 publishes `bun run build --base ./` → dist/index.html, so every asset path stays relative
export default defineConfig({
  base: './',
  build: { target: 'es2020', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0, rollupOptions: { input: { index: 'index.html', stealth: 'stealth.html' } } },
  server: { host: true },
});
