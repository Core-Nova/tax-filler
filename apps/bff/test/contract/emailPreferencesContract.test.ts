// Real answers of the e-mail preference routes (U11) against contracts/openapi/bff.yaml, flag off (404) included.
import { afterEach, describe, it } from 'vitest';
import { CSRF, cookie, firmApp, jwt, type FirmApp } from '../firmHarness.js';
import { OpenApiContract } from './openapi.js';

const contract = new OpenApiContract('bff.yaml');
const path = '/api/v1/notifications/email-preferences';
const key = 'notification GET /v1/email-preferences';
let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const categories = [
  { category: 'security', optional: false, enabled: true },
  { category: 'transactional', optional: false, enabled: true },
  { category: 'reminders', optional: true, enabled: false },
  { category: 'digest', optional: true, enabled: true },
];

describe('e-mail preference answers fit bff.yaml', () => {
  it('reads and changes the categories', async () => {
    ctx = await firmApp(jwt({}));
    ctx.upstream.answers[key] = { status: 200, body: { categories } };
    ctx.upstream.answers['notification PUT /v1/email-preferences'] = {
      status: 200,
      body: { categories },
    };
    contract.check(
      'get',
      path,
      await ctx.app.inject({ method: 'GET', url: path, headers: { cookie } }),
    );
    contract.check(
      'put',
      path,
      await ctx.app.inject({
        method: 'PUT',
        url: path,
        headers: { cookie, 'x-csrf-token': CSRF },
        payload: { settings: [{ category: 'reminders', enabled: false }] },
      }),
    );
  });

  it('answers 404 while the service flag is off and 400 for a malformed change', async () => {
    ctx = await firmApp(jwt({}));
    ctx.upstream.answers[key] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    contract.check(
      'get',
      path,
      await ctx.app.inject({ method: 'GET', url: path, headers: { cookie } }),
    );
    contract.check(
      'put',
      path,
      await ctx.app.inject({
        method: 'PUT',
        url: path,
        headers: { cookie, 'x-csrf-token': CSRF },
        payload: { settings: [] },
      }),
    );
  });
});
