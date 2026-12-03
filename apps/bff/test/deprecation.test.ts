import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { deprecated, deprecationHeaders } from '../src/routes/deprecation.js';

describe('deprecationHeaders', () => {
  it('writes Deprecation as unix seconds, Sunset as the end of the day and a successor link', () => {
    expect(
      deprecationHeaders({ since: '2026-12-01', sunset: '2027-06-30', successor: '/api/v2/x' }),
    ).toEqual({
      Deprecation: '@1796083200',
      Sunset: 'Wed, 30 Jun 2027 23:59:59 GMT',
      Link: '</api/v2/x>; rel="successor-version"',
    });
  });

  it('leaves the link out without a successor', () => {
    expect(Object.keys(deprecationHeaders({ since: '2026-12-01', sunset: '2026-12-01' }))).toEqual([
      'Deprecation',
      'Sunset',
    ]);
  });

  it('refuses a sunset before the deprecation and dates that are not ISO days', () => {
    expect(() => deprecationHeaders({ since: '2027-01-02', sunset: '2027-01-01' })).toThrow();
    expect(() => deprecationHeaders({ since: '1 Dec 2026', sunset: '2027-01-01' })).toThrow();
    expect(() => deprecationHeaders({ since: '2026-13-01', sunset: '2027-01-01' })).toThrow();
  });
});

describe('deprecated hook', () => {
  it('marks only the routes that use it', async () => {
    const app = Fastify();
    app.get(
      '/old',
      { onRequest: deprecated({ since: '2026-12-01', sunset: '2027-06-30' }) },
      async () => ({ ok: true }),
    );
    app.get('/new', async () => ({ ok: true }));
    const old = await app.inject({ method: 'GET', url: '/old' });
    const fresh = await app.inject({ method: 'GET', url: '/new' });
    expect(old.headers.deprecation).toBe('@1796083200');
    expect(old.headers.sunset).toBe('Wed, 30 Jun 2027 23:59:59 GMT');
    expect(fresh.headers.deprecation).toBeUndefined();
    await app.close();
  });
});
