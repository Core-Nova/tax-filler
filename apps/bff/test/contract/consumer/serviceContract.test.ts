// The checker itself (Q02): it must refuse what the contracts forbid, or the consumer tests prove nothing.
import { describe, expect, it } from 'vitest';
import { contractFile, type RecordedRequest } from '../serviceContract.js';
import { example } from './example.js';
import { CASE, TOKEN } from './ids.js';

const filing = contractFile('filing.yaml');
const identity = contractFile('identity.yaml');

function request(
  method: string,
  path: string,
  extra: Partial<RecordedRequest> = {},
): RecordedRequest {
  return {
    method,
    url: new URL(path, 'http://service.invalid'),
    headers: { authorization: `Bearer ${TOKEN}`, ...extra.headers },
    body: extra.body,
  };
}

const json = { 'content-type': 'application/json' };

const postTransition = (body: string | undefined) =>
  filing.requestIssues(request('POST', `/v1/cases/${CASE}/transitions`, { headers: json, body }))
    .issues;

describe('requests', () => {
  it('accepts a declared operation with a valid body and header', () => {
    const answer = filing.requestIssues(
      request('PUT', `/v1/cases/${CASE}/answers/S1`, {
        headers: { ...json, 'if-match': '"7"' },
        body: JSON.stringify({ value: 'yes' }),
      }),
    );
    expect(answer.issues).toEqual([]);
    expect(answer.operation).toEqual({ method: 'PUT', template: '/v1/cases/{id}/answers/{key}' });
  });

  it('refuses an operation the file does not declare, in method and in path', () => {
    expect(filing.requestIssues(request('DELETE', `/v1/cases/${CASE}/answers`)).issues[0]).toMatch(
      /not declared/,
    );
    expect(filing.requestIssues(request('GET', '/v1/nothing')).issues[0]).toMatch(/not declared/);
  });

  it('refuses an undeclared query parameter, a bad path value and a bad query value', () => {
    const query = filing.requestIssues(
      request('GET', `/v1/cases/${CASE}/interview?at=S1&evil=1`),
    ).issues;
    expect(query).toEqual(['query parameter "evil" is not declared']);
    expect(filing.requestIssues(request('GET', '/v1/cases/not-a-uuid')).issues[0]).toMatch(
      /path \{id\}/,
    );
    expect(
      filing.requestIssues(request('GET', `/v1/cases/${CASE}/interview?at=a%20b`)).issues[0],
    ).toMatch(/query "at"/);
  });

  it('refuses a body that does not fit, a body where none is declared, and a missing body', () => {
    expect(postTransition(JSON.stringify({ to: 12 }))[0]).toMatch(/request body/);
    expect(postTransition(undefined)[0]).toMatch(/required and missing/);
    const bodyless = identity.requestIssues(
      request('POST', '/v1/users/me/sessions/sign-out-others', { headers: json, body: '{}' }),
    );
    expect(bodyless.issues).toEqual(['a body is sent but the operation declares none']);
  });

  it('refuses a missing required header, a header the operation does not list, and a missing bearer token', () => {
    const accept = identity.requestIssues(
      request('GET', '/v1/users/me/sessions', { headers: { 'x-extra': '1' } }),
    );
    expect(accept.issues).toEqual(['header "x-extra" is not declared']);
    const bare = identity.requestIssues({
      ...request('GET', '/v1/users/me/sessions'),
      headers: {},
    });
    expect(bare.issues).toEqual(['the operation needs a bearer token']);
    const payment = contractFile('billing.yaml').requestIssues(
      request('POST', `/v1/invoices/${CASE}/payments`, { headers: json, body: '{}' }),
    );
    expect(payment.issues).toContain('required header "Idempotency-Key" is missing');
  });
});

describe('answers', () => {
  const op = { method: 'GET', template: '/v1/cases/{id}' };

  it('accepts a body that fits and refuses a status the operation does not list', () => {
    const ok = { id: CASE, taxYear: 2026, currency: 'EUR', status: 'in_progress', version: 1 };
    expect(filing.responseIssues(op, 200, ok)).toEqual([]);
    expect(filing.responseIssues(op, 418, ok)[0]).toMatch(/does not declare status 418/);
  });

  it('refuses a body with a missing required property or a wrong value, at any depth', () => {
    expect(filing.responseIssues(op, 200, { id: CASE })[0]).toMatch(/required property/);
    const wrong = { id: CASE, taxYear: 2026, currency: 'EUR', status: 'nonsense', version: 1 };
    expect(filing.responseIssues(op, 200, wrong)[0]).toMatch(/allowed values/);
  });

  it('knows which properties are required, optional or undeclared', () => {
    expect(filing.propertyState(op, 200, ['version'])).toBe('required');
    expect(filing.propertyState(op, 200, ['statusNote'])).toBe('optional');
    expect(filing.propertyState(op, 200, ['nothing'])).toBe('undeclared');
  });
});

describe('the example generator', () => {
  it('builds answers the contract accepts, with and without the optional properties', () => {
    const op = { method: 'GET', template: '/v1/cases/{id}/missing' };
    for (const shape of ['minimal', 'full'] as const) {
      const pointer = filing.schemaPointers(op, 200)![0]!;
      const body = example(filing, { $ref: `#${pointer}` }, shape);
      expect(filing.responseIssues(op, 200, body)).toEqual([]);
    }
  });
});
