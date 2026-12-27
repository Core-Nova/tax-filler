import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { MemorySessionStore } from '../src/session.js';
import { FakeFiling, FakeOidc, noDocuments } from './appHarness.js';

let app: FastifyInstance;
let lines: string[];

beforeEach(async () => {
  lines = [];
  app = await buildApp({
    config: loadConfig({ LOG_LEVEL: 'trace' }),
    store: new MemorySessionStore(),
    oidc: new FakeOidc(),
    filing: new FakeFiling(),
    documents: noDocuments,
    logStream: new Writable({
      write(chunk, _enc, done) {
        lines.push(String(chunk));
        done();
      },
    }),
  });
});
afterEach(() => app.close());

/** The `req` parts of the log lines of the requests made so far. */
const requests = () =>
  lines
    .map((line) => JSON.parse(line) as { req?: Record<string, unknown> })
    .flatMap((entry) => (entry.req ? [entry.req] : []));

describe('the request log', () => {
  it('keeps the path and drops the query of the sign-in callback, which carries the code and the state', async () => {
    await app.inject('/api/v1/auth/callback?code=one-time-code&state=secret-state');
    expect(requests()).toEqual([
      expect.objectContaining({ method: 'GET', url: '/api/v1/auth/callback' }),
    ]);
    expect(lines.join('')).not.toMatch(/one-time-code|secret-state/);
  });

  it.each([
    ['a client searched by name', '/api/firm/v1/search?q=Synthetic%20Person'],
    ['a user looked up by address', '/api/admin/users?email=synthetic.person%40example.test'],
    ['an address no route knows', '/no/such/page?Synthetic'],
  ])('never writes %s', async (_what, url) => {
    await app.inject(url);
    expect(requests()).toHaveLength(1);
    expect(lines.join('')).not.toMatch(/synthetic/i);
  });
});
