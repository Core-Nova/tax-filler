import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { coverageFor } from '../../scripts/lib/coverage-thresholds.mjs';

// TP03: the minimum comes from the package type in docs/engineering/service-types.yaml.
export default defineConfig({
  test: { coverage: coverageFor(fileURLToPath(new URL('.', import.meta.url))) },
});
