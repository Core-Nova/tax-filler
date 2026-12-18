import { defineConfig } from 'vitest/config';
import base from './vitest.config';

/** Only the pure money tests: Stryker re-runs them once per mutant, the full suite would take hours. */
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: ['test/interview.test.ts', 'test/finishModel.test.ts', 'test/moneyFormat.test.ts'],
  },
});
