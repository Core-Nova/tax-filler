// The roles screen (2026-12-22): GET /api/firm/v1/roles is built from the permission catalogue alone, every member
// reads it, and the role change itself goes to identity-service through the member record route unchanged.
import { FIRM_ROLES, type FirmRoleName } from '@taxfiller/authz';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PERMISSION_COPY,
  PERMISSION_GROUPS,
  ROLE_COPY,
  type RoleMatrix,
} from '../src/models/firmRoles.js';
import { coverage, roleMatrix } from '../src/services/firmRoles.js';
import { OpenApiContract } from './contract/openapi.js';
import { CSRF, FIRM, cookie, firmApp, jwt, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;

const bffFirm = new OpenApiContract('bff-firm.yaml');
const MEMBERSHIP = '6e7f8091-a2b3-4c4d-9e5f-6a7b8c9d0e1f';
const ROLE_NAMES = Object.keys(FIRM_ROLES) as FirmRoleName[];

function coverageOf(matrix: RoleMatrix, role: string) {
  return matrix.roles.find((r) => r.key === role)?.coverage ?? {};
}

describe('the roles read model', () => {
  it('places every permission a firm role holds in a named group, with both languages of copy', () => {
    const grouped = new Set(PERMISSION_GROUPS.flatMap((g) => g.permissions));
    for (const role of ROLE_NAMES) {
      for (const permission of FIRM_ROLES[role].permissions) {
        expect(grouped.has(permission), permission).toBe(true);
        expect(PERMISSION_COPY[permission]?.bg, permission).toBeTruthy();
        expect(PERMISSION_COPY[permission]?.en, permission).toBeTruthy();
      }
      expect(ROLE_COPY[role].label.bg).toBeTruthy();
    }
    const matrix = roleMatrix([], 'en');
    expect(matrix.groups.map((g) => g.key)).not.toContain('other');
  });

  it('marks a group all, some or none per role, as the catalogue bundles say', () => {
    expect(coverage(['a', 'b'], ['a', 'b'])).toBe('all');
    expect(coverage(['a'], ['a', 'b'])).toBe('some');
    expect(coverage([], ['a'])).toBe('none');
    const matrix = roleMatrix(['reception'], 'en');
    expect(matrix.roles.map((r) => r.key)).toEqual(ROLE_NAMES);
    expect(coverageOf(matrix, 'partner')).toMatchObject({
      team: 'all',
      invoices: 'all',
      automations: 'all',
    });
    expect(coverageOf(matrix, 'accountant')).toMatchObject({
      team: 'none',
      invoices: 'some',
      jobs: 'all',
    });
    expect(coverageOf(matrix, 'read-only')).toMatchObject({
      mail: 'none',
      clients: 'some',
      reports: 'all',
    });
    expect(matrix.canChange).toBe(false);
    expect(roleMatrix(['accountant', 'partner'], 'en').canChange).toBe(true);
  });

  it('labels follow the language', () => {
    expect(roleMatrix([], 'bg').roles[0]?.label).toBe('Съдружник');
    expect(roleMatrix([], 'en').groups.find((g) => g.key === 'aml')?.label).toBe(
      'Anti-money laundering',
    );
  });
});

describe('GET /api/firm/v1/roles', () => {
  afterEach(async () => {
    await ctx.app.close();
  });

  it('answers every member from the catalogue, calls no service and fits the contract', async () => {
    ctx = await firmApp(jwt({ ws: FIRM, ws_roles: ['read-only'] }));
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/roles',
      headers: { cookie, 'accept-language': 'en' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json<RoleMatrix>();
    expect(body.canChange).toBe(false);
    expect(body.roles).toHaveLength(ROLE_NAMES.length);
    expect(ctx.upstream.seen).toEqual([]);
    bffFirm.check('get', '/api/firm/v1/roles', res);
  });

  it('is not found without a firm in the token', async () => {
    ctx = await firmApp(jwt({}));
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/roles',
      headers: { cookie },
    });
    expect(res.statusCode).toBe(404);
  });

  it('passes a role change to identity with the version and relays last_partner unchanged', async () => {
    ctx = await firmApp(jwt({ ws: FIRM, ws_roles: ['partner'] }));
    ctx.upstream.answers[`identity PATCH /v1/members/${MEMBERSHIP}`] = {
      status: 409,
      body: {
        type: 'about:blank',
        title: 'The firm needs a partner',
        status: 409,
        code: 'last_partner',
      },
    };
    const res = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/firm/v1/members/${MEMBERSHIP}`,
      headers: {
        cookie,
        'x-csrf-token': CSRF,
        'if-match': '"3"',
        'content-type': 'application/json',
      },
      payload: { roles: ['accountant'] },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json<{ code: string }>().code).toBe('last_partner');
    const call = ctx.upstream.seen.find((s) => s.service === 'identity')?.call;
    expect(call?.method).toBe('PATCH');
    expect(call?.body).toEqual({ roles: ['accountant'] });
  });
});
