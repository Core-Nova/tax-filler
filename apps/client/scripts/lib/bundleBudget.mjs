// Pure parts of the bundle budgets (MB07): sizes, the +10 % rule and the comparison with a budget file.
import { gzipSync } from 'node:zlib';

/** The margin a new budget gets over what was measured. */
export const BUDGET_MARGIN = 1.1;

/** A budget figure: the measured size plus the margin, rounded up to a whole KiB. */
export function padBudget(measured) {
  return Math.ceil((measured * BUDGET_MARGIN) / 1024) * 1024;
}

/** The size of a buffer and of its gzip. */
export function sizesOf(bytes) {
  return { raw: bytes.length, gzip: gzipSync(bytes).length };
}

/** The names in `keys` whose measured value is above the budget; a key the budget lacks is not checked. */
export function overBudget(got, budget, keys) {
  return keys.filter((k) => budget[k] !== undefined && got[k] > budget[k]);
}

/** `1234567` as `1206 KB`. */
export function kb(n) {
  return `${(n / 1024).toFixed(0)} KB`;
}
