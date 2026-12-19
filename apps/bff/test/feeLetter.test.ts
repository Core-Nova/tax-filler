import { afterEach, describe, expect, it } from 'vitest';
import type { PortalAccessChanged } from '../src/models/portal.js';
import { answerFor, type ClientCase } from './contract/consumer/support.js';
import {
  CLIENT,
  CSRF,
  FIRM,
  JOB,
  KEY,
  MEMBER,
  cookie,
  firmApp,
  jwt,
  memberToken,
  type FirmApp,
} from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => {
  await ctx.app.close();
});

const withoutMatch = { cookie, 'x-csrf-token': CSRF };
const write = { ...withoutMatch, 'if-match': '"3"' };
const OTHER_CLIENT = '7b8c9d0e-1f2a-4b3c-9d4e-5f6a7b8c9d0e';

/** An answer the practice-service contract allows (the fullest one), built from `practice.yaml`. */
function fromContract(hits: string, status?: number, body?: unknown) {
  const testCase: ClientCase<never> = {
    method: 'x',
    hits,
    call: () => Promise.resolve(),
    ...(status === undefined ? {} : { status }),
    ...(body === undefined ? {} : { body }),
  };
  const { status: code, body: content } = answerFor(testCase, 'practice.yaml', 'full');
  return { status: code, body: content };
}

const access: PortalAccessChanged = {
  eventId: KEY,
  occurredAt: '2026-12-09T09:00:00Z',
  firmId: FIRM,
  portalAccessId: '8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f',
  clientId: CLIENT,
  contactId: '9d0e1f2a-3b4c-4d5e-9f6a-7b8c9d0e1f2a',
  accountId: MEMBER,
  active: true,
  rights: [],
  entityIds: [],
};

const postChange = (headers: Record<string, string>, payload: object) =>
  ctx.app.inject({
    method: 'POST',
    url: `/api/firm/v1/proposals/${JOB}/fee-change`,
    headers,
    payload,
  });

async function portalApp() {
  const app = await firmApp(jwt({ ws: FIRM, ws_roles: ['contact'] }));
  await app.portalAccess.apply(access);
  return app;
}

describe('firm fee-change letter', () => {
  it('reads the letter of a proposal with the member token and passes it on unchanged', async () => {
    ctx = await firmApp();
    const answer = fromContract('GET /v1/proposals/{id}/fee-letter');
    ctx.upstream.answers[`practice GET /v1/proposals/${JOB}/fee-letter`] = answer;
    const res = await ctx.app.inject({
      url: `/api/firm/v1/proposals/${JOB}/fee-letter`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(answer.body);
    expect(ctx.upstream.seen.at(-1)).toMatchObject({ service: 'practice', token: memberToken });
  });

  it('relays the 404 of a proposal without a letter and refuses a malformed id', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`practice GET /v1/proposals/${JOB}/fee-letter`] = fromContract(
      'GET /v1/proposals/{id}/fee-letter',
      404,
    );
    const missing = await ctx.app.inject({
      url: `/api/firm/v1/proposals/${JOB}/fee-letter`,
      headers: { cookie },
    });
    expect(missing.statusCode).toBe(404);
    const bad = await ctx.app.inject({
      url: '/api/firm/v1/proposals/not-an-id/fee-letter',
      headers: { cookie },
    });
    expect(bad.statusCode).toBe(404);
  });

  it('applies a percent with If-Match and relays the notice-period refusal on the line date', async () => {
    ctx = await firmApp();
    const refusal = {
      type: 'about:blank',
      title: 'Bad request',
      status: 400,
      code: 'notice_period',
      errors: [{ field: 'lines[0].from', code: 'notice_period' }],
    };
    ctx.upstream.answers[`practice POST /v1/proposals/${JOB}/fee-change`] = fromContract(
      'POST /v1/proposals/{id}/fee-change',
      400,
      refusal,
    );
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/proposals/${JOB}/fee-change`,
      headers: write,
      payload: { percent: '3.5' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json<{ errors: unknown }>().errors).toEqual(refusal.errors);
    const call = ctx.upstream.seen.at(-1)?.call;
    expect(call?.headers['if-match']).toBe('"3"');
    expect(call?.body).toEqual({ percent: '3.5' });
  });

  it('refuses a percent that is no decimal and a change without If-Match, before any call', async () => {
    ctx = await firmApp();
    expect((await postChange(write, { percent: '3,5' })).statusCode).toBe(400);
    expect((await postChange(write, { percent: '3', extra: 1 })).statusCode).toBe(400);
    expect((await postChange(withoutMatch, { percent: '3' })).statusCode).toBe(400);
    expect(ctx.upstream.seen).toEqual([]);
  });
});

describe('portal fee-change letters', () => {
  it('reads one sent letter and the letters of the contact client group with the contact token', async () => {
    ctx = await portalApp();
    const letter = fromContract('GET /v1/portal/proposals/{id}/fee-letter');
    const letters = fromContract('GET /v1/portal/clients/{id}/fee-letters');
    ctx.upstream.answers[`practice GET /v1/portal/proposals/${JOB}/fee-letter`] = letter;
    ctx.upstream.answers[`practice GET /v1/portal/clients/${CLIENT}/fee-letters`] = letters;
    const one = await ctx.app.inject({
      url: `/api/portal/v1/proposals/${JOB}/fee-letter`,
      headers: { cookie },
    });
    const list = await ctx.app.inject({ url: '/api/portal/v1/fee-letters', headers: { cookie } });
    expect(one.json()).toEqual(letter.body);
    expect(list.json()).toEqual(letters.body);
    expect(ctx.upstream.seen.every((s) => s.service === 'practice')).toBe(true);
  });

  it('keeps the list to the contact own client groups and asks which one when there is a choice', async () => {
    ctx = await portalApp();
    const other = await ctx.app.inject({
      url: `/api/portal/v1/fee-letters?client=${OTHER_CLIENT}`,
      headers: { cookie },
    });
    expect(other.statusCode).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);
    await ctx.portalAccess.apply({ ...access, portalAccessId: JOB, clientId: OTHER_CLIENT });
    const choice = await ctx.app.inject({ url: '/api/portal/v1/fee-letters', headers: { cookie } });
    expect(choice.statusCode).toBe(400);
    expect(choice.json<{ code: string }>().code).toBe('client_required');
  });

  it('relays the 404 of a proposal without a sent letter', async () => {
    ctx = await portalApp();
    ctx.upstream.answers[`practice GET /v1/portal/proposals/${JOB}/fee-letter`] = fromContract(
      'GET /v1/portal/proposals/{id}/fee-letter',
      404,
    );
    const res = await ctx.app.inject({
      url: `/api/portal/v1/proposals/${JOB}/fee-letter`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(404);
  });
});
