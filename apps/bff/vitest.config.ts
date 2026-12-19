import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { coverageFor } from '../../scripts/lib/coverage-thresholds.mjs';

export default defineConfig({
  // TP03: the minimum comes from the app type in docs/engineering/service-types.yaml
  test: { coverage: coverageFor(fileURLToPath(new URL('.', import.meta.url))) },
});
