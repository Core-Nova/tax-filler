// The BFF reads only part of some upstream answers and keeps its own narrower types for them
// (src/models/finish.ts). These checks fail `tsc` (pnpm --filter @taxfiller/bff typecheck) when the
// upstream contract changes so that its type no longer fits what the BFF reads.
import type { FilingApi, TaxEngineApi } from '@taxfiller/api-types';
import { describe, expect, it } from 'vitest';
import type { Computation, Issue, MissingEntry } from '../src/models/finish.js';

/** `true` when A is assignable to B, else `never` (so a `const x: Fits<..> = true` stops compiling). */
type Fits<A, B> = [A] extends [B] ? true : never;

const engineComputation: Fits<TaxEngineApi.components['schemas']['Computation'], Computation> =
  true;
const engineIssue: Fits<TaxEngineApi.components['schemas']['Issue'], Issue> = true;
const filingMissing: Fits<FilingApi.components['schemas']['MissingEntry'], MissingEntry> = true;

describe('upstream contract types fit what the BFF reads', () => {
  it('tax-engine Computation and Issue, filing-service MissingEntry', () => {
    expect([engineComputation, engineIssue, filingMissing]).toEqual([true, true, true]);
  });
});
