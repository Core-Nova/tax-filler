// The client keeps its own, looser types for some shapes (an unknown question type is a text field, an unknown
// outcome reason is the generic stop screen). These checks fail `tsc` when the BFF contract (bff.yaml) changes so
// that what the BFF sends no longer fits what the client reads.
import type { components } from '@taxfiller/api-types';
import { describe, expect, it } from 'vitest';
import type { DetailsFields } from '../src/features/finish/model/types';
import type { Step } from '../src/interview/types';

/** `true` when A is assignable to B, else `never` (so a `const x: Fits<..> = true` stops compiling). */
type Fits<A, B> = [A] extends [B] ? true : never;
type Schemas = components['schemas'];

const interviewStep: Fits<Schemas['InterviewStep'], Step> = true;
const storedDetails: Fits<Schemas['DetailsFields'], DetailsFields> = true;

describe('the BFF contract types fit what the client reads', () => {
  it('InterviewStep and DetailsFields', () => {
    expect([interviewStep, storedDetails]).toEqual([true, true]);
  });
});
