import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { coverageFor } from '../../scripts/lib/coverage-thresholds.mjs';

// The admin app is served on 8088. In development /api is proxied to a BFF (default 8080), so the
// browser sees one origin (http://localhost:8088) and the BFF's admin origin rule holds.
const bff = process.env['ADMIN_BFF_URL'] ?? 'http://localhost:8080';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  server: {
    port: 8088,
    strictPort: true,
    proxy: { '/api': { target: bff, changeOrigin: false } },
  },
  preview: { port: 8088 },
  build: { outDir: 'dist', sourcemap: true },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/setup.ts'],
    // TP03: the minimum comes from the app type in docs/engineering/service-types.yaml
    coverage: coverageFor(fileURLToPath(new URL('.', import.meta.url))),
  },
});
