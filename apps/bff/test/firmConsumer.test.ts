// V44, V45, V47: the firm's legal details, the text of a power of attorney for members, a private person's contract and
// its settlement, and that the end of an AML clearance never reaches a live stream.
import { afterEach, describe, expect, it } from 'vitest';
import { firmEventsOf, portalEventsOf } from '../src/models/firmEvents.js';
import { CSRF, FIRM, JOB, cookie, firmApp, jwt, memberToken, type FirmApp } from './firmHarness.js';

const problem = (status: number, code: string) => ({
  status,
  body: { type: 'about:blank', title: 'Refused', status, code },
});
const DETAILS_ANSWER = {
  name: null,
  seat: null,
  address: null,
  phone: null,
  email: null,
  registerEntry: null,
  vatRegistered: null,
  vatNumber: null,
  complete: false,
  missing: ['name'],
  version: 0,
  updatedAt: null,
};

let ctx: FirmApp;
afterEach(async () => ctx.app.close());

const write = { cookie, 'x-csrf-token': CSRF };
const DETAILS = '/api/firm/v1/settings/legal-details';
const get = (url: string) => ctx.app.inject({ url, headers: { cookie } });

describe('the firm side of what a client is shown', () => {
  it('reads and saves the legal details with the member token and If-Match', async () => {
    ctx = await firmApp(memberToken);
    ctx.upstream.answers['practice GET /v1/firm-legal-details'] = {
      status: 200,
      body: DETAILS_ANSWER,
    };
    expect((await get(DETAILS)).statusCode).toBe(200);
    ctx.upstream.answers['practice PUT /v1/firm-legal-details'] = problem(409, 'record_changed');
    const res = await ctx.app.inject({
      method: 'PUT',
      url: DETAILS,
      headers: { ...write, 'if-match': '"2"' },
      payload: { name: 'Example Firm Ltd', vatRegistered: false },
    });
    expect([res.statusCode, res.json<{ code: string }>().code]).toEqual([409, 'record_changed']);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      headers: { 'if-match': '"2"' },
      body: { name: 'Example Firm Ltd', vatRegistered: false },
    });
    expect(ctx.upstream.seen.every((s) => s.token === memberToken)).toBe(true);
    const unknown = await ctx.app.inject({
      method: 'PUT',
      url: DETAILS,
      headers: write,
      payload: { owner: 'x' },
    });
    expect(unknown.statusCode).toBe(400);
  });

  it('reads the text of a power and the contract, and settles a withdrawal', async () => {
    ctx = await firmApp(memberToken);
    await get(`/api/firm/v1/poas/${JOB}/text`);
    await get(`/api/firm/v1/proposals/${JOB}/consumer-contract`);
    const settle = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/proposals/${JOB}/consumer-contract/settlement`,
      headers: write,
      payload: { lines: [{ index: 0, performedPercent: '40' }] },
    });
    expect(settle.statusCode).toBe(200);
    expect(ctx.upstream.seen.map((s) => `${s.call.method} ${s.call.path}`)).toEqual([
      `GET /v1/poas/${JOB}/text`,
      `GET /v1/proposals/${JOB}/consumer-contract`,
      `POST /v1/proposals/${JOB}/consumer-contract/settlement`,
    ]);
    const number = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/proposals/${JOB}/consumer-contract/settlement`,
      headers: write,
      payload: { lines: [{ index: 0, performedPercent: 40 }] },
    });
    expect(number.statusCode).toBe(400);
  });

  it('is not there for a portal contact', async () => {
    ctx = await firmApp(jwt({ ws: FIRM, ws_roles: ['contact'] }));
    for (const url of [DETAILS, `/api/firm/v1/poas/${JOB}/text`]) {
      expect((await get(url)).statusCode).toBe(404);
    }
    expect(ctx.upstream.seen).toEqual([]);
  });

  it('does not send the end of a clearance to any stream (V47)', () => {
    const payload = { firmId: FIRM, amlFileId: JOB, clientId: JOB, eventId: JOB };
    const subject = 'compliance.aml.clearance_ended.v1';
    expect(firmEventsOf(subject, payload, 0)).toEqual([]);
    expect(portalEventsOf(subject, payload, 0)).toEqual([]);
  });
});
