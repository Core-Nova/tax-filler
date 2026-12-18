import { afterEach, describe, expect, it } from 'vitest';
import { CSRF, cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };
const TEMPLATE = '7d2c4c1e-1111-4a4a-9b9b-000000000008';

describe('recurring work (AF08)', () => {
  it('generates through work-service with the member token and passes the result on', async () => {
    ctx = await firmApp();
    const result = { asOf: '2035-02-01', created: 3, existing: 1, templates: 2, missingRules: [] };
    ctx.upstream.answers['work POST /v1/job-templates/generate'] = { status: 200, body: result };
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/job-templates/generate?asOf=2035-02-01',
      headers: write,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(result);
    const seen = ctx.upstream.seen.at(-1);
    expect(seen?.token).toBe(memberToken);
    expect(seen?.call).toMatchObject({
      method: 'POST',
      path: '/v1/job-templates/generate?asOf=2035-02-01',
    });
    const today = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/job-templates/generate',
      headers: write,
    });
    expect(today.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe('/v1/job-templates/generate');
  });

  it('refuses a bad day and a write without the CSRF token; a flag that is off comes back as 404', async () => {
    ctx = await firmApp();
    const bad = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/job-templates/generate?asOf=tomorrow',
      headers: write,
    });
    expect(bad.statusCode).toBe(400);
    const noCsrf = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/job-templates/generate',
      headers: { cookie },
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(ctx.upstream.seen).toHaveLength(0);
    const off = { type: 'x', title: 'Not found', status: 404, code: 'not_found' };
    ctx.upstream.answers['work POST /v1/job-templates/generate'] = { status: 404, body: off };
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/job-templates/generate',
      headers: write,
    });
    expect(res.statusCode).toBe(404);
  });

  it('passes the job templates as records of work-service with their status labels', async () => {
    ctx = await firmApp();
    const envelope = {
      id: TEMPLATE,
      type: 'job_template',
      version: 1,
      status: { key: 'paused', tone: 'neutral' },
      actions: [{ key: 'resume', to: 'active' }],
      data: { name: 'VAT monthly', serviceKey: 'vat_monthly', recurrence: 'monthly' },
    };
    ctx.upstream.answers[`work GET /v1/job-templates/${TEMPLATE}`] = {
      status: 200,
      body: envelope,
    };
    const res = await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/job-templates/${TEMPLATE}`,
      headers: { cookie, 'accept-language': 'en' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().status.label).toBe('Paused');
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(`/v1/job-templates/${TEMPLATE}`);
  });
});
