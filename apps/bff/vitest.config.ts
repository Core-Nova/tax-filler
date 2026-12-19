import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { coverageFor } from '../../scripts/lib/coverage-thresholds.mjs';

const require = createRequire(import.meta.url);

/**
 * graphql 16 ships a CommonJS build (`main`) and an ES module build (`module`) without an `exports` map. Node, and so
 * the BFF at run time and the externalised graphql-yoga under Vitest, load the CommonJS one; Vite would hand the BFF's
 * own sources the ES one. Two copies break `instanceof GraphQLError`, so the tests load the one Node loads.
 */
export default defineConfig({
  resolve: { alias: [{ find: /^graphql$/, replacement: require.resolve('graphql') }] },
  // TP03: the minimum comes from the app type in docs/engineering/service-types.yaml
  test: { coverage: coverageFor(fileURLToPath(new URL('.', import.meta.url))) },
});
