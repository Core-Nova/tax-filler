import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { acceptsBearer, bearerClients } from '../src/bearerPolicy.js';
import { loadConfig } from '../src/config.js';
import { HttpOidcClient, type Identity, type OidcClient, type TokenSet } from '../src/oidc.js';
import { MemorySessionStore } from '../src/session.js';
import type { DocumentClient, FilingClient } from '../src/upstream.js';

/** A fixed clock (2026-12-09T09:00:00Z): the result does not depend on the hour the test runs. */
const FIXED_NOW = 1_796_806_800_000;

const MOBILE = 'taxfiller-mobile';

describe('bearer policy (G10)', () => {
  const clients = bearerClients(` ${MOBILE} , ,other-app`);

  it('reads the configured client list', () => {
    expect([...clients]).toEqual([MOBILE, 'other-app']);
    expect(bearerClients('').size).toBe(0);
  });

  it("takes only the phone app's own tokens", () => {
    const person = { userId: 'u1', roles: ['TAX_USER'] };
    expect(acceptsBearer({ ...person, clientId: MOBILE, delegated: false }, clients)).toBe(true);
    // the web app's tokens never leave the BFF; the admin panel's belong to the admin API
    expect(acceptsBearer({ ...person, clientId: 'taxfiller-bff', delegated: false }, clients)).toBe(
      false,
    );
    expect(
      acceptsBearer({ ...person, clientId: 'taxfiller-admin', delegated: false }, clients),
    ).toBe(false);
    // a token that names no client
    expect(acceptsBearer({ ...person, clientId: '', delegated: false }, clients)).toBe(false);
    // an acting token, even with an accepted azp
    expect(acceptsBearer({ ...person, clientId: MOBILE, delegated: true }, clients)).toBe(false);
  });
});

/** Answers `verifyAccessToken` from a table: the token text names the identity. */
class TableOidc implements OidcClient {
  constructor(private table: Record<string, Identity>) {}
  authorizeUrl() {
    return 'http://identity.test/oauth2/authorize';
  }
  async exchangeCode(): Promise<TokenSet> {
    throw new Error('not used');
  }
  async refresh(): Promise<TokenSet> {
    throw new Error('not used');
  }
  async verifyAccessToken(token: string): Promise<Identity> {
    const found = this.table[token];
    if (!found) throw new Error('bad token');
    return found;
  }
  async register() {
    return { status: 500, body: undefined };
  }
  async verifyEmail() {
    return { status: 500, body: undefined };
  }
  async requestPasswordReset() {
    return { status: 500, body: undefined };
  }
  async confirmPasswordReset() {
    return { status: 500, body: undefined };
  }
}

const me = (app: FastifyInstance, token: string) =>
  app.inject({ method: 'GET', url: '/api/v1/me', headers: { authorization: `Bearer ${token}` } });

describe('bearer requests to the BFF', () => {
  let app: FastifyInstance;
  const person = { userId: 'user-1', roles: ['TAX_USER'] };

  beforeAll(async () => {
    const oidc = new TableOidc({
      'app-token': { ...person, clientId: MOBILE, delegated: false },
      'web-token': { ...person, clientId: 'taxfiller-bff', delegated: false },
      'acting-token': { ...person, clientId: MOBILE, delegated: true },
    });
    app = await buildApp({
      config: loadConfig({ LOG_LEVEL: 'silent' }),
      store: new MemorySessionStore(() => FIXED_NOW),
      oidc,
      filing: {} as FilingClient,
      documents: {} as DocumentClient,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it("accepts the phone app's token", async () => {
    const res = await me(app, 'app-token');
    expect(res.statusCode).toBe(200);
    expect(res.json().via).toBe('bearer');
  });

  it("refuses another client's token and an acting token as invalid_token", async () => {
    for (const token of ['web-token', 'acting-token']) {
      const res = await me(app, token);
      expect(res.statusCode).toBe(401);
      expect(res.json().code).toBe('invalid_token');
    }
  });
});

describe('HttpOidcClient reads azp and act', () => {
  let server: Server;
  let sign: (claims: Record<string, unknown>) => Promise<string>;
  let oidc: HttpOidcClient;
  const issuer = 'http://identity.test';

  beforeAll(async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk: JWK = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
    server = createServer((_req, res) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ keys: [jwk] }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const config = loadConfig({
      LOG_LEVEL: 'silent',
      IDENTITY_ISSUER: issuer,
      IDENTITY_INTERNAL_URL: `http://127.0.0.1:${port}`,
    });
    oidc = new HttpOidcClient(config);
    sign = (claims) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
        .setIssuer(issuer)
        .setAudience(config.AUDIENCE)
        .setSubject('user-1')
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(privateKey);
  });

  afterAll(() => {
    server.close();
  });

  it('maps azp to clientId and act to delegated', async () => {
    const own = await oidc.verifyAccessToken(await sign({ azp: MOBILE, roles: ['TAX_USER'] }));
    expect(own).toMatchObject({ userId: 'user-1', clientId: MOBILE, delegated: false });
    const acting = await oidc.verifyAccessToken(
      await sign({ azp: 'taxfiller-bff', act: { sub: 'acc-1' } }),
    );
    expect(acting).toMatchObject({ clientId: 'taxfiller-bff', delegated: true });
    const anonymous = await oidc.verifyAccessToken(await sign({}));
    expect(anonymous.clientId).toBe('');
  });
});
