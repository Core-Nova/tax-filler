// Consumer contract: the BFF's sign-in and password calls to identity-service, its machine token, the `/version` read
// of every service, and the generic record calls to the firm services (Q02).
import { describe, expect } from 'vitest';
import { HttpRecordUpstream } from '../../../src/clients/records.js';
import { ServiceTokenSource } from '../../../src/clients/serviceToken.js';
import { HttpVersionClient } from '../../../src/clients/version.js';
import { loadConfig } from '../../../src/config.js';
import { HttpOidcClient } from '../../../src/oidc.js';
import { defineClientSuite, type ClientCase } from './support.js';
import { BASE, TOKEN } from './ids.js';

const config = loadConfig({ LOG_LEVEL: 'silent' });
const tokenAnswer = (result: unknown) => expect(result).toBeDefined();

describe('identity-service: sign-in, registration and password reset', () => {
  defineClientSuite({
    name: 'HttpOidcClient',
    contract: 'identity.yaml',
    make: () => new HttpOidcClient({ ...config, IDENTITY_INTERNAL_URL: BASE }),
    clientClass: HttpOidcClient,
    helpers: ['json', 'token'],
    noHop: {
      authorizeUrl: 'builds the address of the browser redirect; no call is made',
      verifyAccessToken:
        'checks a JWT against the JWKS (`/oauth2/jwks`), fetched by the jose library itself',
    },
    cases: [
      {
        method: 'exchangeCode',
        hits: 'POST /oauth2/token',
        call: (c) => c.exchangeCode('code-1', 'verifier-1'),
        body: {
          access_token: 'access-1',
          refresh_token: 'refresh-1',
          expires_in: 300,
          token_type: 'Bearer',
        },

        check: tokenAnswer,
      },
      {
        method: 'refresh',
        hits: 'POST /oauth2/token',
        call: (c) => c.refresh('refresh-1'),
        body: {
          access_token: 'access-1',
          refresh_token: 'refresh-1',
          expires_in: 300,
          token_type: 'Bearer',
        },

        check: tokenAnswer,
      },
      {
        method: 'register',
        hits: 'POST /v1/users',
        call: (c) => c.register('person@example.com', 'a synthetic phrase', undefined, '192.0.2.1'),
      },
      {
        method: 'verifyEmail',
        hits: 'POST /v1/users/verify',
        call: (c) => c.verifyEmail('link-token'),
      },
      {
        method: 'requestPasswordReset',
        hits: 'POST /v1/password-reset/requests',
        call: (c) => c.requestPasswordReset('person@example.com', '192.0.2.1'),
      },
      {
        method: 'confirmPasswordReset',
        hits: 'POST /v1/password-reset/confirm',
        call: (c) => c.confirmPasswordReset('link-token', 'a synthetic phrase'),
      },
    ],
  });
  defineClientSuite({
    name: 'ServiceTokenSource',
    contract: 'identity.yaml',
    make: () =>
      new ServiceTokenSource({
        tokenUrl: `${BASE}/oauth2/token`,
        clientId: 'bff-service',
        clientSecret: 'secret',
        scope: 'flags:read',
      }),
    clientClass: ServiceTokenSource,
    helpers: ['fetchToken'],
    cases: [
      {
        method: 'token',
        hits: 'POST /oauth2/token',
        call: (c) => c.token(),
        body: {
          access_token: 'access-1',
          refresh_token: 'refresh-1',
          expires_in: 300,
          token_type: 'Bearer',
        },

        check: (result) => expect(typeof result).toBe('string'),
      },
    ],
  });
});

const SERVICES: [string, string][] = [
  ['identity.yaml', 'identity-service'],
  ['filing.yaml', 'filing-service'],
  ['document.yaml', 'document-service'],
  ['submission.yaml', 'submission-service'],
  ['notification.yaml', 'notification-service'],
  ['audit.yaml', 'audit-service'],
  ['tax-engine.yaml', 'tax-engine'],
  ['admin.yaml', 'admin-service'],
  ['billing.yaml', 'billing-service'],
  ['practice.yaml', 'practice-service'],
  ['work.yaml', 'work-service'],
  ['conversation.yaml', 'conversation-service'],
  ['compliance.yaml', 'compliance-service'],
  ['insights.yaml', 'insights-service'],
];

describe('every service answers GET /version as its contract says', () => {
  const cases: ClientCase<HttpVersionClient>[] = SERVICES.map(([file, name]) => ({
    method: 'fetch',
    hits: 'GET /version',
    contract: file,
    call: (c) => c.fetch({ name, baseUrl: BASE }),
    check: (result) =>
      expect(result).toMatchObject({ version: expect.any(String), commit: expect.any(String) }),
  }));
  defineClientSuite({
    name: 'HttpVersionClient',
    contract: 'identity.yaml',
    make: () => new HttpVersionClient(),
    clientClass: HttpVersionClient,
    helpers: [],
    cases,
  });
});

const recordUpstream = () => new HttpRecordUpstream({ practice: BASE, work: BASE });

describe('the record calls of the firm services', () => {
  defineClientSuite({
    name: 'HttpRecordUpstream',
    contract: 'practice.yaml',
    make: recordUpstream,
    clientClass: HttpRecordUpstream,
    helpers: [],
    cases: [
      {
        method: 'call',
        hits: 'GET /v1/clients',
        call: (c) =>
          c.call('practice', TOKEN, { method: 'GET', path: '/v1/clients?limit=5', headers: {} }),
      },
      {
        method: 'call',
        hits: 'GET /v1/jobs',
        contract: 'work.yaml',
        call: (c) => c.call('work', TOKEN, { method: 'GET', path: '/v1/jobs', headers: {} }),
      },
    ],
  });
});
