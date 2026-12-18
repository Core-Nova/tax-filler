// The client's types for the interview, details and documents are the generated ones (@taxfiller/api-types) with a
// few looser keys (an unknown question type is a text field, an unknown outcome reason is the generic stop screen,
// a newer enum value is echoed). These checks fail `tsc` when the BFF contract (bff.yaml) changes so that what the
// BFF sends no longer fits what the client reads, or what the client sends no longer fits the contract.
import type { components } from '@taxfiller/api-types';
import { describe, expect, it } from 'vitest';
import type { DocItem, DocumentValues, Proposal, RequiredDoc } from '../src/documents/types';
import type {
  DetailsFields,
  DetailsResponse,
  PutDetailsBody,
} from '../src/features/finish/model/types';
import type { InterviewResponse, Step } from '../src/interview/types';

/** `true` when A is assignable to B, else `never` (so a `const x: Fits<..> = true` stops compiling). */
type Fits<A, B> = [A] extends [B] ? true : never;
type Schemas = components['schemas'];

const interviewStep: Fits<Schemas['InterviewStep'], Step> = true;
const interviewResponse: Fits<Schemas['InterviewResponse'], InterviewResponse> = true;
const storedDetails: Fits<Schemas['DetailsFields'], DetailsFields> = true;
const detailsResponse: Fits<Schemas['DetailsResponse'], DetailsResponse> = true;
// The body is sent with the enum keys as plain strings; the BFF validates them (400 `validation_failed`).
const putDetails: Fits<
  Omit<PutDetailsBody, 'taxResidence' | 'children' | 'spouse'>,
  Omit<Schemas['PutDetailsRequest'], 'taxResidence' | 'children' | 'spouse'>
> = true;
const requiredDoc: Fits<Schemas['RequiredDocument'], RequiredDoc> = true;
const documentItem: Fits<Schemas['Document'], DocItem> = true;
const proposal: Fits<Schemas['Proposal'], Proposal> = true;
const values: Fits<Schemas['DocumentValues'], DocumentValues> = true;

describe('the BFF contract types fit what the client reads and sends', () => {
  it('interview, details and documents', () => {
    expect([
      interviewStep,
      interviewResponse,
      storedDetails,
      detailsResponse,
      putDetails,
      requiredDoc,
      documentItem,
      proposal,
      values,
    ]).toEqual(Array(9).fill(true));
  });
});
