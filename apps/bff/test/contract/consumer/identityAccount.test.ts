// Consumer contract: the identity-service clients of the account screen, the workspace switcher, firm invites and the
// delegation calls (Q02). Each public method of the client is called against a capturing transport; the request must be
// an operation of contracts/openapi/identity.yaml with a valid body, and a contract-valid answer must come back whole.
import { describe, expect } from 'vitest';
import { HttpExportClient, HttpIdentityAccountClient } from '../../../src/clients/account.js';
import { HttpIdentityFirmInviteClient } from '../../../src/clients/firmInvite.js';
import { HttpIdentityPortalInviteClient } from '../../../src/clients/portalInvite.js';
import { HttpIdentityWorkspaceClient } from '../../../src/clients/workspaces.js';
import { EXPORT_PARTS } from '../../../src/models/account.js';
import { defineClientSuite, type ClientCase } from './support.js';
import { BASE, FIRM, OTHER, TOKEN } from './ids.js';

type Account = HttpIdentityAccountClient;
const make = () => new HttpIdentityAccountClient(BASE);

const accountCases: ClientCase<Account>[] = [
  { method: 'sessions', hits: 'GET /v1/users/me/sessions', call: (c) => c.sessions(TOKEN) },
  {
    method: 'revokeSession',
    hits: 'DELETE /v1/users/me/sessions/{sessionId}',
    call: (c) => c.revokeSession(TOKEN, OTHER),
  },
  {
    method: 'signOutEverywhere',
    hits: 'POST /v1/users/me/sessions/sign-out-everywhere',
    call: (c) => c.signOutEverywhere(TOKEN),
  },
  {
    method: 'signOutOthers',
    hits: 'POST /v1/users/me/sessions/sign-out-others',
    call: (c) => c.signOutOthers(TOKEN),
  },
  {
    method: 'reauthenticateWithPassword',
    hits: 'POST /v1/users/me/reauthentication/password',
    call: (c) => c.reauthenticateWithPassword(TOKEN, 'a synthetic phrase'),
  },
  {
    method: 'changePassword',
    hits: 'POST /v1/users/me/password',
    call: (c) => c.changePassword(TOKEN, 'a synthetic phrase'),
  },
  {
    method: 'requestEmailChange',
    hits: 'POST /v1/users/me/email-change',
    call: (c) => c.requestEmailChange(TOKEN, 'person@example.com'),
  },
  {
    method: 'confirmEmailChange',
    hits: 'POST /v1/users/me/email-change/confirm',
    call: (c) => c.confirmEmailChange(TOKEN, 'link-token'),
  },
  { method: 'me', hits: 'GET /v1/users/me', call: (c) => c.me(TOKEN) },
  { method: 'phone', hits: 'GET /v1/users/me/phone', call: (c) => c.phone(TOKEN) },
  {
    method: 'setPhone',
    hits: 'PUT /v1/users/me/phone',
    call: (c) => c.setPhone(TOKEN, '+359000000000'),
  },
  {
    method: 'resendPhoneCode',
    hits: 'POST /v1/users/me/phone/code',
    call: (c) => c.resendPhoneCode(TOKEN),
  },
  {
    method: 'confirmPhone',
    hits: 'POST /v1/users/me/phone/confirm',
    call: (c) => c.confirmPhone(TOKEN, '123456'),
  },
  { method: 'removePhone', hits: 'DELETE /v1/users/me/phone', call: (c) => c.removePhone(TOKEN) },
  {
    method: 'deleteAccount',
    hits: 'DELETE /v1/users/me',
    call: (c) => c.deleteAccount(TOKEN, 'a synthetic phrase'),
  },
  {
    method: 'startReauthentication',
    hits: 'POST /v1/users/me/reauthentication',
    call: (c) => c.startReauthentication(TOKEN),
  },
  {
    method: 'signInMethods',
    hits: 'GET /v1/users/me/sign-in-methods',
    call: (c) => c.signInMethods(TOKEN),
  },
  {
    method: 'startGoogleLink',
    hits: 'POST /v1/users/me/sign-in-methods/google',
    call: (c) => c.startGoogleLink(TOKEN),
  },
  {
    method: 'unlinkGoogle',
    hits: 'DELETE /v1/users/me/sign-in-methods/google',
    call: (c) => c.unlinkGoogle(TOKEN),
  },
  { method: 'consents', hits: 'GET /v1/users/me/consents', call: (c) => c.consents(TOKEN) },
  {
    method: 'decideConsent',
    hits: 'POST /v1/users/me/consents',
    call: (c) =>
      c.decideConsent(TOKEN, {
        purpose: 'analytics',
        version: '1',
        decision: 'given',
        channel: 'web',
      }),
  },
];

describe('identity-service: account client', () => {
  defineClientSuite({
    name: 'HttpIdentityAccountClient',
    contract: 'identity.yaml',
    make,
    clientClass: HttpIdentityAccountClient,
    helpers: ['call'],
    cases: accountCases,
  });
});

type Exports = HttpExportClient;
const urls = Object.fromEntries(EXPORT_PARTS.map((part) => [part, `${BASE}/${part}`])) as Record<
  (typeof EXPORT_PARTS)[number],
  string
>;
const FILES: Record<(typeof EXPORT_PARTS)[number], string> = {
  identity: 'identity.yaml',
  filing: 'filing.yaml',
  documents: 'document.yaml',
  submission: 'submission.yaml',
  notifications: 'notification.yaml',
  support: 'admin.yaml',
  billing: 'billing.yaml',
};
const exportCase = (part: (typeof EXPORT_PARTS)[number]): ClientCase<Exports> => ({
  method: 'fetchPart',
  hits: 'GET /v1/users/me/export',
  contract: FILES[part],
  call: (c) => c.fetchPart(part, TOKEN),
  check: (result, answer) => {
    expect(result).toEqual({ part, status: answer.status, body: answer.body });
  },
});

describe('the export parts', () => {
  defineClientSuite({
    name: 'HttpExportClient',
    contract: 'identity.yaml',
    make: () => new HttpExportClient(urls),
    clientClass: HttpExportClient,
    helpers: [],
    cases: EXPORT_PARTS.map(exportCase),
  });
});

describe('identity-service: workspace switcher, firm and portal invitations', () => {
  defineClientSuite({
    name: 'HttpIdentityWorkspaceClient',
    contract: 'identity.yaml',
    make: () => new HttpIdentityWorkspaceClient(BASE),
    clientClass: HttpIdentityWorkspaceClient,
    helpers: [],
    cases: [
      { method: 'firms', hits: 'GET /v1/users/me/firms', call: (c) => c.firms(TOKEN) },
      {
        method: 'switchTo',
        hits: 'POST /v1/users/me/active-firm',
        call: (c) => c.switchTo(TOKEN, FIRM),
      },
    ],
  });
  defineClientSuite({
    name: 'HttpIdentityFirmInviteClient',
    contract: 'identity.yaml',
    make: () => new HttpIdentityFirmInviteClient(BASE),
    clientClass: HttpIdentityFirmInviteClient,
    helpers: [],
    cases: [
      { method: 'accept', hits: 'POST /v1/invites/accept', call: (c) => c.accept(TOKEN, 'code-1') },
    ],
  });
  defineClientSuite({
    name: 'HttpIdentityPortalInviteClient',
    contract: 'identity.yaml',
    make: () => new HttpIdentityPortalInviteClient(BASE),
    clientClass: HttpIdentityPortalInviteClient,
    helpers: [],
    cases: [
      {
        method: 'accept',
        hits: 'POST /v1/contact-invites/accept',
        call: (c) => c.accept(TOKEN, 'code-1'),
      },
      { method: 'firms', hits: 'GET /v1/users/me/firms', call: (c) => c.firms(TOKEN) },
    ],
  });
});
