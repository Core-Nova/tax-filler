// The properties of upstream answers the BFF reads (Q02), against what the contracts promise. Every entry names where
// the BFF reads the property. A property the contract marks required needs no excuse; one it marks optional, nullable
// or does not declare must say how the BFF copes (`handled`), and an excuse for a property that has since become
// required fails, so the excuses only shrink. Covers the taxpayer finish path (home, review, missing, prepare,
// approval) and the sign-in token; the firm screens' reads are checked by the hop observer (`hops.ts`) as answers.
import { describe, expect, it } from 'vitest';
import { toCase } from '../../../src/services/finish.js';
import { contractFile, type PropertyState } from '../serviceContract.js';

interface Read {
  contract: string;
  hit: string;
  status: number;
  /** Dotted path in the answer, `[]` for an array item. */
  path: string;
  /** Where the BFF reads it. */
  at: string;
  /** Set when the contract does not promise it: how the BFF copes with its absence. */
  handled?: string;
  /** The state the contract has today when it is not `required` (kept so the excuse cannot go stale unnoticed). */
  state?: PropertyState;
}

const CASE = 'GET /v1/cases/{id}';
const rows: Read[] = [
  ...['id', 'taxYear', 'currency', 'status', 'version'].map((field) => ({
    contract: 'filing.yaml',
    hit: CASE,
    status: 200,
    path: field,
    at: 'src/services/finish.ts:74 toCase',
  })),
  {
    contract: 'filing.yaml',
    hit: CASE,
    status: 200,
    path: 'outcome',
    at: 'src/services/finish.ts toSavedOutcome',
    handled: 'absent means no saved stop screen',
    state: 'optional',
  },
  {
    contract: 'filing.yaml',
    hit: 'GET /v1/cases/{id}/computation',
    status: 200,
    path: 'caseVersion',
    at: 'src/services/finish.ts:170',
  },
  {
    contract: 'filing.yaml',
    hit: 'GET /v1/cases/{id}/computation',
    status: 200,
    path: 'computation',
    at: 'src/services/finish.ts:165',
  },
  {
    contract: 'filing.yaml',
    hit: 'GET /v1/cases/{id}/computation',
    status: 200,
    path: 'computation.tax',
    at: 'src/services/finish.ts:166 and src/services/prepare.ts:122',
    handled:
      'filing.yaml types `computation` as an open object ("tax-engine Computation unchanged"); tax-engine.yaml requires `tax`. A result without it is a 502, never a crash',
    state: 'undeclared',
  },
  {
    contract: 'filing.yaml',
    hit: 'GET /v1/cases/{id}/missing',
    status: 200,
    path: 'missing',
    at: 'src/services/finish.ts:145',
  },
  {
    contract: 'filing.yaml',
    hit: 'GET /v1/cases/{id}/missing',
    status: 200,
    path: 'case',
    at: 'src/services/finish.ts:168',
  },
  {
    contract: 'filing.yaml',
    hit: 'GET /v1/cases/{id}/missing',
    status: 200,
    path: 'missing.[].key',
    at: 'src/services/finish.ts:112 missingEntries',
  },
  {
    contract: 'filing.yaml',
    hit: 'GET /v1/cases/{id}/missing',
    status: 200,
    path: 'missing.[].kind',
    at: 'src/services/finish.ts:112 missingEntries',
  },
  {
    contract: 'filing.yaml',
    hit: 'GET /v1/cases/{id}/documents',
    status: 200,
    path: 'documents',
    at: 'src/services/home.ts:72, src/services/finish.ts:231',
  },
  {
    contract: 'filing.yaml',
    hit: 'POST /v1/cases/{id}/transitions',
    status: 200,
    path: 'status',
    at: 'src/services/approval.ts:40 (the bare case, as filing.yaml declares it)',
  },
  {
    contract: 'filing.yaml',
    hit: 'POST /v1/cases/{id}/transitions',
    status: 200,
    path: 'case',
    at: 'src/services/approval.ts:40',
    handled:
      'filing.yaml answers the case itself; the BFF reads `body.case` first and falls back to the body, so both shapes work',
    state: 'undeclared',
  },
  {
    contract: 'submission.yaml',
    hit: 'GET /v1/preparations',
    status: 200,
    path: 'preparations',
    at: 'src/services/finish.ts:176',
  },
  ...['id', 'caseId', 'caseVersion', 'createdAt'].map((field) => ({
    contract: 'submission.yaml',
    hit: 'POST /v1/preparations',
    status: 201,
    path: field,
    at: 'src/services/finish.ts:46 toPreparation (a missing one is a 502)',
  })),
  ...['access_token', 'refresh_token', 'expires_in'].map((field) => ({
    contract: 'identity.yaml',
    hit: 'POST /oauth2/token',
    status: 200,
    path: field,
    at: 'src/oidc.ts:211-221',
    handled:
      field === 'access_token'
        ? 'a missing access token is an OidcError, the sign-in fails closed'
        : field === 'refresh_token'
          ? 'absent means no refresh (client_credentials has none)'
          : 'absent means 300 seconds',
    state: 'undeclared' as PropertyState,
  })),
];

describe('fields the BFF reads from upstream answers', () => {
  it.each(rows.map((r) => [`${r.contract} ${r.hit} ${r.status} .${r.path}`, r] as const))(
    '%s',
    (_name, read) => {
      const [method, template] = read.hit.split(' ');
      const found = contractFile(read.contract).propertyState(
        { method: method!, template: template! },
        read.status,
        read.path.split('.'),
      );
      expect(found, `${read.at}`).toBe(read.state ?? 'required');
      if (read.state)
        expect(
          read.handled,
          'a property the contract does not promise needs its excuse',
        ).toBeTruthy();
    },
  );
});

/** The values the BFF accepts where the contract allows more: pinned, so the day either side moves the test says so. */
describe('known mismatch: the case values the BFF accepts are fewer than filing.yaml allows', () => {
  const stored = {
    id: '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90',
    taxYear: 2026,
    currency: 'EUR',
    version: 1,
  };
  const caseSchema = contractFile('filing.yaml').deref({ $ref: '#/components/schemas/Case' }) as {
    properties: { status: { enum: string[] }; currency: { pattern: string } };
  };

  it('a case in `filing`, `correcting` or `closed` is dropped by toCase (bff.yaml lists seven statuses)', () => {
    const missing = ['filing', 'correcting', 'closed'];
    expect(caseSchema.properties.status.enum).toEqual(expect.arrayContaining(missing));
    for (const status of missing) expect(toCase({ ...stored, status })).toBeNull();
  });

  it('a case in any currency but BGN and EUR is dropped by toCase (filing.yaml: any ISO 4217 code)', () => {
    expect(caseSchema.properties.currency.pattern).toBe('^[A-Z]{3}$');
    expect(toCase({ ...stored, status: 'in_progress', currency: 'XTD' })).toBeNull();
  });
});
