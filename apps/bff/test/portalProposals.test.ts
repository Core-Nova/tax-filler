import { afterEach, describe, expect, it } from 'vitest';
import type { PortalAccessChanged } from '../src/models/portal.js';
import { addressHash } from '../src/routes/portalProposals.js';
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
  type FirmApp,
} from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const contactToken = jwt({ ws: FIRM, ws_roles: ['contact'] });
const write = { cookie, 'x-csrf-token': CSRF };
const OTHER_CLIENT = '7b8c9d0e-1f2a-4b3c-9d4e-5f6a7b8c9d0e';
const HASH = 'a'.repeat(64);

const access: PortalAccessChanged = {
  eventId: KEY,
  occurredAt: '2026-12-09T09:00:00Z',
  firmId: FIRM,
  portalAccessId: '8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f',
  clientId: CLIENT,
  contactId: '9d0e1f2a-3b4c-4d5e-9f6a-7b8c9d0e1f2a',
  accountId: MEMBER,
  active: true,
  rights: ['sign'],
  entityIds: [],
};

async function portalApp() {
  const app = await firmApp(contactToken);
  await app.portalAccess.apply(access);
  return app;
}

const post = (url: string, payload: object) =>
  ctx.app.inject({ method: 'POST', url, headers: write, payload });

describe('portal proposals (AF32)', () => {
  it('lists the proposals of the contact client group and reads one through practice-service with the contact token', async () => {
    ctx = await portalApp();
    ctx.upstream.answers[`practice GET /v1/portal/clients/${CLIENT}/proposals`] = {
      status: 200,
      body: { items: [] },
    };
    ctx.upstream.answers[`practice GET /v1/portal/proposals/${JOB}`] = {
      status: 200,
      body: { id: JOB, status: 'viewed', open: true },
    };
    const list = await ctx.app.inject({ url: '/api/portal/v1/proposals', headers: { cookie } });
    expect(list.json()).toEqual({ items: [] });
    const one = await ctx.app.inject({
      url: `/api/portal/v1/proposals/${JOB}`,
      headers: { cookie },
    });
    expect(one.json<{ status: string }>().status).toBe('viewed');
    expect(ctx.upstream.seen.every((s) => s.service === 'practice')).toBe(true);
    const other = await ctx.app.inject({
      url: `/api/portal/v1/proposals?client=${OTHER_CLIENT}`,
      headers: { cookie },
    });
    expect(other.statusCode).toBe(404);
  });

  it('accepting sends the tick, the typed name, the text hash and a hash of the address, never the address', async () => {
    ctx = await portalApp();
    ctx.upstream.answers[`practice POST /v1/portal/proposals/${JOB}/accept`] = {
      status: 200,
      body: { id: JOB, status: 'signed' },
    };
    const res = await post(`/api/portal/v1/proposals/${JOB}/accept`, {
      consent: true,
      signerName: 'Example Signer',
      contentHash: HASH,
    });
    expect(res.statusCode).toBe(200);
    const sent = ctx.upstream.seen[0]?.call.body as Record<string, unknown>;
    expect(sent).toMatchObject({ consent: true, signerName: 'Example Signer', contentHash: HASH });
    expect(sent.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(sent)).not.toContain('127.0.0.1');
    expect(addressHash(JOB, '10.0.0.1')).not.toBe(addressHash(JOB, '10.0.0.2'));
    expect(addressHash(JOB, '10.0.0.1')).not.toBe(addressHash(CLIENT, '10.0.0.1'));
  });

  it('refuses a short name, a bad hash, a missing tick, extra fields and an empty reason before practice-service', async () => {
    ctx = await portalApp();
    const url = `/api/portal/v1/proposals/${JOB}/accept`;
    const ok = { consent: true, signerName: 'Example Signer', contentHash: HASH };
    for (const bad of [
      { ...ok, signerName: 'X' },
      { ...ok, contentHash: 'abc' },
      { signerName: ok.signerName, contentHash: HASH },
      { ...ok, ipHash: HASH },
    ]) {
      expect((await post(url, bad)).statusCode).toBe(400);
    }
    expect(
      (await post(`/api/portal/v1/proposals/${JOB}/decline`, { reason: ' ' })).statusCode,
    ).toBe(400);
    expect((await post(`/api/portal/v1/proposals/not-a-uuid/accept`, ok)).statusCode).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);
  });

  it('declining passes the reason and relays a refusal unchanged', async () => {
    ctx = await portalApp();
    ctx.upstream.answers[`practice POST /v1/portal/proposals/${JOB}/decline`] = {
      status: 409,
      body: { code: 'transition_not_allowed' },
    };
    const res = await post(`/api/portal/v1/proposals/${JOB}/decline`, { reason: 'Too expensive' });
    expect(res.statusCode).toBe(409);
    expect(res.json<{ code: string }>().code).toBe('transition_not_allowed');
    expect(ctx.upstream.seen[0]?.call.body).toEqual({ reason: 'Too expensive' });
  });
});

const STATEMENT = { textVersion: '2027-01' };

const problem = (status: number, code: string) => ({
  status,
  body: { type: 'about:blank', title: 'Refused', status, code },
});

describe('a private person (V44)', () => {
  const accept = `/api/portal/v1/proposals/${JOB}/accept`;
  const signed = { consent: true, signerName: 'Example Signer', contentHash: HASH };

  it('passes the information hash and both statements on to practice-service', async () => {
    ctx = await portalApp();
    ctx.upstream.answers[`practice POST /v1/portal/proposals/${JOB}/accept`] = {
      status: 200,
      body: { id: JOB, status: 'signed' },
    };
    const body = {
      ...signed,
      consumerInformationHash: HASH,
      expressRequest: STATEMENT,
      withdrawalAcknowledgement: STATEMENT,
    };
    expect((await post(accept, body)).statusCode).toBe(200);
    expect(ctx.upstream.seen[0]?.call.body).toMatchObject(body);
    expect((await post(accept, { ...signed, expressRequest: {} })).statusCode).toBe(400);
  });

  it('never relays the firm hold to her (V47)', async () => {
    ctx = await portalApp();
    ctx.upstream.answers[`practice POST /v1/portal/proposals/${JOB}/accept`] = problem(
      409,
      'clearance_required',
    );
    const res = await post(accept, signed);
    expect([res.statusCode, res.json<{ code: string }>().code]).toEqual([
      409,
      'transition_not_allowed',
    ]);
    expect(res.body).not.toContain('clearance');
  });

  it('gives the confirmation and takes the withdrawal, relaying its refusals', async () => {
    ctx = await portalApp();
    ctx.upstream.answers[`practice GET /v1/portal/proposals/${JOB}/contract`] = {
      status: 200,
      body: { proposalId: JOB, fileName: 'c.txt', mediaType: 'text/plain', document: 'x' },
    };
    const copy = await ctx.app.inject({
      url: `/api/portal/v1/proposals/${JOB}/contract`,
      headers: { cookie },
    });
    expect(copy.statusCode).toBe(200);
    expect(copy.headers['cache-control']).toBe('no-store');
    ctx.upstream.answers[`practice POST /v1/portal/proposals/${JOB}/withdrawal`] = problem(
      409,
      'withdrawal_period_over',
    );
    const url = `/api/portal/v1/proposals/${JOB}/withdrawal`;
    const body = { statementVersion: '2027-01', consumerName: 'Example Signer' };
    const over = await post(url, body);
    expect([over.statusCode, over.json<{ code: string }>().code]).toEqual([
      409,
      'withdrawal_period_over',
    ]);
    expect(ctx.upstream.seen.at(-1)?.call.body).toEqual(body);
    expect((await post(url, { statementVersion: '2027-01' })).statusCode).toBe(400);
  });
});
