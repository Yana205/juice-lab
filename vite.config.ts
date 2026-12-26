import { defineConfig } from 'vitest/config';

// Static site: no backend, relative base so it works on any static host.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    // Two pages: the lab itself and the playable-ad style loop.
    rollupOptions: { input: ['index.html', 'playable.html'] },
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
