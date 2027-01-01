// Request checks that live in the route files, seen from outside: what passes, what is 400, and what a 400 says.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppHarness } from '../appHarness.js';
import { CSRF, cookie, firmApp, type FirmApp } from '../firmHarness.js';

const CASE = '0f8fad5b-d9cb-469f-a165-70867728950e';
const harness = new AppHarness();

function putAnswer(caseId: string, headers: Record<string, string>, payload: object) {
  return harness.app.inject({
    method: 'PUT',
    url: `/api/v1/cases/${caseId}/answers/S1`,
    payload,
    headers,
  });
}

function putRounding(ctx: FirmApp, payload: object) {
  return ctx.app.inject({
    method: 'PUT',
    url: '/api/firm/v1/time-settings/rounding',
    headers: { cookie, 'x-csrf-token': CSRF },
    payload,
  });
}

describe('answers of a return', () => {
  let headers: Record<string, string>;

  beforeEach(async () => {
    await harness.make();
    const { cookie: session, csrf } = await harness.signedIn();
    headers = { cookie: session, 'x-csrf-token': csrf };
  });

  it.each([
    CASE,
    '5df41881-3aed-3515-88a7-2f4a814cf09e',
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-0000-0000-000000000001',
    '11111111-1111-1111-1111-111111111111',
    'ffffffff-ffff-ffff-ffff-ffffffffffff',
  ])('takes the id %s as the services write it', async (caseId) => {
    expect((await putAnswer(caseId, headers, { value: 'yes' })).statusCode).toBe(200);
    expect(harness.filing.calls.at(-1)?.args.slice(0, 3)).toEqual([caseId, 'S1', 'yes']);
  });

  it('refuses a malformed id', async () => {
    expect(
      (await putAnswer('0f8fad5bd9cb469fa16570867728950e', headers, { value: 'yes' })).statusCode,
    ).toBe(404);
    expect(harness.filing.calls).toHaveLength(0);
  });

  it.each([[{}], [{ value: null }], [{ value: 1, other: 2 }]])(
    'passes the value of %j on, also when there is none: filing-service decides',
    async (body: { value?: unknown }) => {
      expect((await putAnswer(CASE, headers, body)).statusCode).toBe(200);
      expect(harness.filing.calls.at(-1)?.args[2]).toEqual(body.value);
    },
  );
});

describe('a refused body', () => {
  let ctx: FirmApp;
  afterEach(async () => ctx.app.close());

  it('is told apart from a good one without the words of the validation library', async () => {
    ctx = await firmApp();
    const refused = await putRounding(ctx, { minutes: 'synthetic-7731', mode: 'down', extra: 1 });
    expect(refused.statusCode).toBe(400);
    expect(refused.json()).toMatchObject({ code: 'validation_failed' });
    expect(refused.body).not.toMatch(/synthetic-7731|expected|received|unrecognized|issues|Zod/i);
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('leaves the range of the minutes to work-service', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work PUT /v1/time-settings/rounding'] = { status: 204, body: undefined };
    for (const minutes of [-1, 0, 15, 9_007_199_254_740_992])
      expect((await putRounding(ctx, { minutes, mode: 'up' })).statusCode).toBe(204);
    for (const minutes of [1.5, '15', null])
      expect((await putRounding(ctx, { minutes, mode: 'up' })).statusCode).toBe(400);
  });
});
