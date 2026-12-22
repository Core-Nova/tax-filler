// AF41 side effect, put right: only the journal upload names 413 `file_too_large` and 415 `unsupported_content_type`
// (contracts/openapi/bff-firm.yaml). Every other route answers an unreadable body with the same status as before and the
// code `malformed_request` (bff.yaml `Problem`).
import { afterEach, describe, expect, it } from 'vitest';
import { AppHarness, REQUESTS } from './appHarness.js';
import { CSRF, CLIENT, cookie, firmApp, type FirmApp } from './firmHarness.js';

const ESTIMATE = REQUESTS;
const OVER_ONE_MIB = 'a'.repeat(1024 * 1024 + 1);

describe('an unreadable body on an ordinary route', () => {
  const harness = new AppHarness();
  afterEach(async () => {
    await harness.app.close();
  });

  it('past the 1 MiB limit is 413 malformed_request', async () => {
    await harness.make();
    const res = await harness.app.inject({
      method: 'POST',
      url: ESTIMATE,
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ pad: OVER_ONE_MIB }),
    });
    expect(res.statusCode).toBe(413);
    expect(res.json<{ code: string }>().code).toBe('malformed_request');
  });

  it('of a type no parser reads is 415 malformed_request', async () => {
    await harness.make();
    const res = await harness.app.inject({
      method: 'POST',
      url: ESTIMATE,
      headers: { 'content-type': 'application/pdf' },
      payload: 'x',
    });
    expect(res.statusCode).toBe(415);
    expect(res.json<{ code: string }>().code).toBe('malformed_request');
  });

  it('that is not JSON is 400 malformed_request', async () => {
    await harness.make();
    const res = await harness.app.inject({
      method: 'POST',
      url: ESTIMATE,
      headers: { 'content-type': 'application/json' },
      payload: '{not json',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json<{ code: string }>().code).toBe('malformed_request');
  });
});

const mapping = '/api/firm/v1/bookkeeping/account-mapping';
const putMapping = (ctx: FirmApp, type: string, payload: string) =>
  ctx.app.inject({
    method: 'PUT',
    url: `${mapping}?client=${CLIENT}`,
    headers: { cookie, 'x-csrf-token': CSRF, 'content-type': type },
    payload,
  });

describe('an unreadable body on a firm route other than the journal upload', () => {
  let ctx: FirmApp;
  afterEach(async () => {
    await ctx.app.close();
  });

  it('keeps malformed_request for a body past the limit and for another type', async () => {
    ctx = await firmApp();
    const big = await putMapping(ctx, 'application/json', JSON.stringify({ pad: OVER_ONE_MIB }));
    expect([big.statusCode, big.json<{ code: string }>().code]).toEqual([413, 'malformed_request']);
    const odd = await putMapping(ctx, 'application/pdf', 'x');
    expect([odd.statusCode, odd.json<{ code: string }>().code]).toEqual([415, 'malformed_request']);
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});

describe('the journal upload keeps its contracted answers', () => {
  let ctx: FirmApp;
  afterEach(async () => {
    await ctx.app.close();
  });
  const url = `/api/firm/v1/bookkeeping/journal-imports?client=${CLIENT}`;

  it('answers 413 file_too_large and 415 unsupported_content_type from the framework, before any call', async () => {
    ctx = await firmApp();
    const headers = { cookie, 'x-csrf-token': CSRF };
    const big = await ctx.app.inject({
      method: 'POST',
      url,
      headers: { ...headers, 'content-type': 'text/csv' },
      payload: Buffer.alloc(5 * 1024 * 1024 + 1, 0x61),
    });
    expect([big.statusCode, big.json<{ code: string }>().code]).toEqual([413, 'file_too_large']);
    const pdf = await ctx.app.inject({
      method: 'POST',
      url,
      headers: { ...headers, 'content-type': 'application/pdf' },
      payload: 'x',
    });
    expect([pdf.statusCode, pdf.json<{ code: string }>().code]).toEqual([
      415,
      'unsupported_content_type',
    ]);
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});
