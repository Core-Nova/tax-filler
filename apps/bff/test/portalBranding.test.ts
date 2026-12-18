import { afterEach, describe, expect, it } from 'vitest';
import type { PortalAccessChanged } from '../src/models/portal.js';
import { brandingOf, inView, pageInView } from '../src/services/portalView.js';
import {
  CLIENT,
  CSRF,
  FIRM,
  KEY,
  MEMBER,
  cookie,
  envelope,
  firmApp,
  jwt,
  memberToken,
  page,
  type FirmApp,
} from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const contactToken = jwt({ ws: FIRM, ws_roles: ['contact'] });
const ENTITY = '7b8c9d0e-1f2a-4b3c-9d4e-5f6a7b8c9d0e';
const OTHER_ENTITY = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const OTHER_CLIENT = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const PNG = 'iVBORw0KGgo=';

const access = (over: Partial<PortalAccessChanged> = {}): PortalAccessChanged => ({
  eventId: KEY,
  occurredAt: '2026-12-09T09:00:00Z',
  firmId: FIRM,
  portalAccessId: '8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f',
  clientId: CLIENT,
  contactId: '9d0e1f2a-3b4c-4d5e-9f6a-7b8c9d0e1f2a',
  accountId: MEMBER,
  active: true,
  rights: ['pay'],
  entityIds: [],
  ...over,
});

async function portalApp() {
  const app = await firmApp(contactToken);
  await app.portalAccess.apply(access());
  return app;
}

const invoice = (id: string, clientId: string, entityId?: string) =>
  envelope('invoice', 'issued', {
    id,
    data: { number: id.slice(0, 4), clientId, ...(entityId ? { entityId } : {}) },
  });

describe('portal entity switcher (AF27)', () => {
  it('keeps the records of the chosen client group and entity; a group-wide record stays', () => {
    const view = { client: CLIENT, entity: ENTITY };
    expect(inView({ data: { clientId: CLIENT, entityId: ENTITY } }, view)).toBe(true);
    expect(inView({ data: { clientId: CLIENT } }, view)).toBe(true);
    expect(inView({ data: { clientId: CLIENT, entityId: OTHER_ENTITY } }, view)).toBe(false);
    expect(inView({ data: { clientId: OTHER_CLIENT, entityId: ENTITY } }, view)).toBe(false);
    const body = { items: [1], nextCursor: 'x' };
    expect(pageInView(body, {})).toBe(body);
  });

  it('invoices and the home to-dos follow client and entity; the page keeps its cursor', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['billing GET /v1/portal/invoices'] = {
      status: 200,
      body: {
        ...page([
          invoice('11111111-1111-4111-8111-111111111111', CLIENT, ENTITY),
          invoice('22222222-2222-4222-8222-222222222222', CLIENT, OTHER_ENTITY),
          invoice('33333333-3333-4333-8333-333333333333', CLIENT),
        ]),
        nextCursor: 'next',
      },
    };
    const list = await ctx.app.inject({
      url: `/api/portal/v1/invoices?client=${CLIENT}&entity=${ENTITY}&limit=20`,
      headers: { cookie },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().items.map((i: { id: string }) => i.id.slice(0, 1))).toEqual(['1', '3']);
    expect(list.json().nextCursor).toBe('next');
    expect(ctx.upstream.seen[0]?.call.path).toBe('/v1/portal/invoices?limit=20');

    const home = await ctx.app.inject({
      url: `/api/portal/v1/home?client=${CLIENT}&entity=${OTHER_ENTITY}`,
      headers: { cookie },
    });
    expect(home.json().todos.map((t: { id: string }) => t.id.slice(0, 1))).toEqual(['2', '3']);
    const all = await ctx.app.inject({ url: '/api/portal/v1/home', headers: { cookie } });
    expect(all.json().todos).toHaveLength(3);
  });

  it('documents pass the entity to document-service; a malformed entity is 400', async () => {
    ctx = await portalApp();
    await ctx.app.inject({
      url: `/api/portal/v1/documents?client=${CLIENT}&entity=${ENTITY}`,
      headers: { cookie },
    });
    expect(ctx.upstream.pathOf('document', '/v1/files')).toBe(
      `/v1/files?client=${CLIENT}&entity=${ENTITY}`,
    );
    const bad = await ctx.app.inject({
      url: '/api/portal/v1/documents?entity=nope',
      headers: { cookie },
    });
    expect(bad.statusCode).toBe(400);
  });
});

describe('portal branding (AF27)', () => {
  const stored = {
    displayName: ' Example Books ',
    accentColour: '#1f5f8b',
    onAccentColour: '#ffffff',
    logo: { contentType: 'image/png', data: PNG, sha256: 'a'.repeat(64) },
    version: 3,
  };

  it('keeps only well-formed values: no SVG logo, no colour pair the service did not choose', () => {
    expect(brandingOf(stored)).toEqual({
      displayName: 'Example Books',
      accentColour: '#1f5f8b',
      onAccentColour: '#ffffff',
      logo: `data:image/png;base64,${PNG}`,
    });
    expect(
      brandingOf({
        accentColour: '#1f5f8b',
        onAccentColour: '#777777',
        logo: { contentType: 'image/svg+xml', data: PNG },
      }),
    ).toEqual({});
    expect(brandingOf({ accentColour: 'red', onAccentColour: '#ffffff' })).toEqual({});
  });

  it("the portal reads its firm's branding with no token; practice's 404 passes on", async () => {
    ctx = await portalApp();
    ctx.upstream.answers[`practice GET /v1/public/branding/${FIRM}`] = {
      status: 200,
      body: stored,
    };
    const res = await ctx.app.inject({ url: '/api/portal/v1/branding', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json().displayName).toBe('Example Books');
    expect(ctx.upstream.seen[0]).toMatchObject({ service: 'practice', token: '' });
    ctx.upstream.answers[`practice GET /v1/public/branding/${FIRM}`] = {
      status: 404,
      body: { code: 'not_found', status: 404 },
    };
    const off = await ctx.app.inject({ url: '/api/portal/v1/branding', headers: { cookie } });
    expect(off.statusCode).toBe(404);
  });

  it('the invitation landing reads a firm by id without a session, cacheable', async () => {
    ctx = await firmApp(memberToken);
    ctx.upstream.answers[`practice GET /v1/public/branding/${FIRM}`] = {
      status: 200,
      body: stored,
    };
    const res = await ctx.app.inject({ url: `/api/v1/portal-branding/${FIRM}` });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=300');
    expect(res.json().onAccentColour).toBe('#ffffff');
    const bad = await ctx.app.inject({ url: '/api/v1/portal-branding/not-a-firm' });
    expect(bad.statusCode).toBe(404);
  });
});

describe('firm branding settings (AF27)', () => {
  const write = { cookie, 'x-csrf-token': CSRF };

  it("passes reads and changes to practice-service with the member's token", async () => {
    ctx = await firmApp(memberToken);
    const read = await ctx.app.inject({ url: '/api/firm/v1/branding', headers: { cookie } });
    expect(read.statusCode).toBe(200);
    const put = await ctx.app.inject({
      method: 'PUT',
      url: '/api/firm/v1/branding',
      headers: write,
      payload: { displayName: 'Example Books', accentColour: '#1F5F8B' },
    });
    expect(put.statusCode).toBe(200);
    const logo = await ctx.app.inject({
      method: 'PUT',
      url: '/api/firm/v1/branding/logo',
      headers: write,
      payload: { contentType: 'image/png', data: PNG },
    });
    expect(logo.statusCode).toBe(200);
    const removed = await ctx.app.inject({
      method: 'DELETE',
      url: '/api/firm/v1/branding/logo',
      headers: write,
    });
    expect(removed.statusCode).toBe(200);
    expect(ctx.upstream.seen.map((s) => `${s.service} ${s.call.method} ${s.call.path}`)).toEqual([
      'practice GET /v1/firm-branding',
      'practice PUT /v1/firm-branding',
      'practice PUT /v1/firm-branding/logo',
      'practice DELETE /v1/firm-branding/logo',
    ]);
    expect(ctx.upstream.seen[0]?.token).toBe(memberToken);
  });

  it('refuses an SVG, a colour that is not #rrggbb and unknown fields before practice-service', async () => {
    ctx = await firmApp(memberToken);
    const bodies: [string, Record<string, string>][] = [
      ['/api/firm/v1/branding/logo', { contentType: 'image/svg+xml', data: PNG }],
      ['/api/firm/v1/branding', { accentColour: 'blue' }],
      ['/api/firm/v1/branding', { displayName: 'x', css: 'body{}' }],
    ];
    for (const [url, payload] of bodies) {
      const res = await ctx.app.inject({ method: 'PUT', url, headers: write, payload });
      expect(res.statusCode).toBe(400);
    }
    expect(ctx.upstream.seen).toEqual([]);
  });

  it("practice-service's low_contrast refusal comes back unchanged", async () => {
    ctx = await firmApp(memberToken);
    const problem = {
      code: 'validation_failed',
      status: 400,
      errors: [{ field: 'accentColour', code: 'low_contrast' }],
    };
    ctx.upstream.answers['practice PUT /v1/firm-branding'] = { status: 400, body: problem };
    const res = await ctx.app.inject({
      method: 'PUT',
      url: '/api/firm/v1/branding',
      headers: write,
      payload: { accentColour: '#777777' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().errors).toEqual([{ field: 'accentColour', code: 'low_contrast' }]);
  });
});
