import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { MemorySessionStore } from '../src/session.js';
import type { OidcClient } from '../src/oidc.js';
import type { DocumentClient, FilingClient } from '../src/upstream.js';

/** A fixed clock (2026-12-09T09:00:00Z): the result does not depend on the hour the test runs. */
const FIXED_NOW = 1_796_806_800_000;

async function make(env: Record<string, string> = {}) {
  return buildApp({
    config: loadConfig({ LOG_LEVEL: 'silent', ...env }),
    store: new MemorySessionStore(() => FIXED_NOW),
    oidc: {} as OidcClient,
    filing: {} as FilingClient,
    documents: {} as DocumentClient,
  });
}

/** P10: the headers the OWASP ZAP baseline looks for on every BFF answer. */
describe('BFF security headers', () => {
  let app: FastifyInstance;
  afterEach(async () => app.close());

  it('closes every answer: no sniffing, framing, referrer, device features or cross-origin embedding', async () => {
    app = await make();
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['content-security-policy']).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    );
    expect(res.headers['permissions-policy']).toContain('camera=()');
    expect(res.headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(res.headers['cross-origin-embedder-policy']).toBe('require-corp');
    expect(res.headers['cross-origin-resource-policy']).toBe('same-site');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('sets the same headers on errors and unknown routes', async () => {
    app = await make();
    for (const url of ['/api/v1/me', '/robots.txt']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(res.headers['cross-origin-resource-policy']).toBe('same-site');
    }
  });

  it('sends HSTS only when the cookies are Secure (TLS)', async () => {
    app = await make();
    expect((await app.inject({ method: 'GET', url: '/api/v1/health' })).headers).not.toHaveProperty(
      'strict-transport-security',
    );
    await app.close();
    app = await make({ COOKIE_SECURE: 'true' });
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.headers['strict-transport-security']).toBe('max-age=31536000; includeSubDomains');
  });
});
