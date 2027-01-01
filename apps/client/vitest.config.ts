import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vitest/config';
import { coverageFor } from '../../scripts/lib/coverage-thresholds.mjs';
import shared from './vitest.shared';

/** The web test project (`vitest.shared.ts`) with its coverage minimum. */
export default mergeConfig(
  shared,
  defineConfig({
    // TP03: the minimum comes from the app type in docs/engineering/service-types.yaml
    test: { coverage: coverageFor(fileURLToPath(new URL('.', import.meta.url))) },
  }),
);
