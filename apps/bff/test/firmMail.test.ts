import { afterEach, describe, expect, it } from 'vitest';
import { CSRF, cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };
const settings = {
  configured: true,
  localPart: 'example-firm',
  displayName: 'Example Firm',
  address: 'example-firm@mail.taxfiller.localhost',
  fromAddress: 'example-firm@mail.taxfiller.localhost',
  mailboxId: null,
  customDomain: null,
  customLocalPart: null,
  domainStatus: 'none',
  records: [],
  checkedAt: null,
  verifiedAt: null,
  updatedAt: '2026-12-18T08:00:00Z',
};

describe('firm mail settings routes (AF14)', () => {
  it('reads, sets and verifies through conversation-service with the member token', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['conversation GET /v1/mail-settings'] = { status: 200, body: settings };
    const read = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/mail-settings',
      headers: { cookie },
    });
    expect(read.statusCode).toBe(200);
    expect(read.json()).toEqual(settings);
    expect(ctx.upstream.seen.at(-1)).toMatchObject({ service: 'conversation', token: memberToken });
    ctx.upstream.answers['conversation PUT /v1/mail-settings'] = { status: 200, body: settings };
    const payload = {
      localPart: 'example-firm',
      displayName: 'Example Firm',
      customDomain: 'example.test',
    };
    const set = await ctx.app.inject({
      method: 'PUT',
      url: '/api/firm/v1/mail-settings',
      headers: write,
      payload,
    });
    expect(set.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'PUT',
      path: '/v1/mail-settings',
      body: payload,
    });
    ctx.upstream.answers['conversation POST /v1/mail-settings/verify'] = {
      status: 200,
      body: { ...settings, domainStatus: 'failed' },
    };
    const verify = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/mail-settings/verify',
      headers: write,
    });
    expect(verify.json().domainStatus).toBe('failed');
  });

  it('refuses a malformed body and passes a 404 (flag off) on unchanged', async () => {
    ctx = await firmApp();
    for (const payload of [
      { localPart: 'Not Valid', displayName: 'X' },
      { localPart: 'ok-firm', displayName: '' },
      { localPart: 'ok-firm', displayName: 'X', customDomain: 'no_tld' },
      { localPart: 'ok-firm', displayName: 'X', extra: 1 },
    ]) {
      const bad = await ctx.app.inject({
        method: 'PUT',
        url: '/api/firm/v1/mail-settings',
        headers: write,
        payload,
      });
      expect(bad.statusCode).toBe(400);
    }
    ctx.upstream.answers['conversation GET /v1/mail-settings'] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    const off = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/mail-settings',
      headers: { cookie },
    });
    expect(off.statusCode).toBe(404);
  });
});
