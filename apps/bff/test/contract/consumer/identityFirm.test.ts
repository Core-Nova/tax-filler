// Consumer contract: identity-service calls of the workspace, accountant, delegation, approval-link, break-glass and
// admin screens, the public legal texts, and filing-service's approval-link routes (Q02).
import { describe, expect } from 'vitest';
import {
  HttpIdentityManagedClientsClient,
  HttpIdentityWorkspaceDirectoryClient,
} from '../../../src/clients/accountantWorkspaces.js';
import { HttpAccountantClient } from '../../../src/clients/accountants.js';
import {
  HttpFilingApprovalLinkClient,
  HttpIdentityApprovalLinksClient,
} from '../../../src/clients/approvalLinks.js';
import { HttpBreakGlassClient } from '../../../src/clients/breakGlass.js';
import { HttpIdentityDelegationClient } from '../../../src/clients/delegation.js';
import { HttpIdentityAdminClient } from '../../../src/clients/identityAdmin.js';
import { HttpLegalClient } from '../../../src/clients/legal.js';
import { defineClientSuite } from './support.js';
import { BASE, CASE, CLIENT, FIRM, OTHER, TOKEN, USER } from './ids.js';

const identity = 'identity.yaml';

describe('identity-service: workspaces and managed clients', () => {
  defineClientSuite({
    name: 'HttpIdentityWorkspaceDirectoryClient',
    contract: identity,
    make: () => new HttpIdentityWorkspaceDirectoryClient(BASE),
    clientClass: HttpIdentityWorkspaceDirectoryClient,
    helpers: [],
    cases: [
      { method: 'list', hits: 'GET /v1/workspaces', call: (c) => c.list(TOKEN) },
      { method: 'get', hits: 'GET /v1/workspaces/{id}', call: (c) => c.get(TOKEN, FIRM) },
    ],
  });
  defineClientSuite({
    name: 'HttpIdentityManagedClientsClient',
    contract: identity,
    make: () => new HttpIdentityManagedClientsClient(BASE),
    clientClass: HttpIdentityManagedClientsClient,
    helpers: ['clientsPath'],
    cases: [
      { method: 'list', hits: 'GET /v1/workspaces/{id}/clients', call: (c) => c.list(TOKEN, FIRM) },
      {
        method: 'create',
        hits: 'POST /v1/workspaces/{id}/clients',
        call: (c) =>
          c.create(TOKEN, FIRM, { displayName: 'Synthetic client', email: 'person@example.com' }),
      },
      {
        method: 'setArchived',
        hits: 'POST /v1/workspaces/{id}/clients/{taxpayerId}/archive',
        call: (c) => c.setArchived(TOKEN, FIRM, CLIENT, true),
      },
      {
        method: 'setArchived',
        hits: 'POST /v1/workspaces/{id}/clients/{taxpayerId}/unarchive',
        call: (c) => c.setArchived(TOKEN, FIRM, CLIENT, false),
      },
      {
        method: 'invite',
        hits: 'POST /v1/workspaces/{id}/clients/{taxpayerId}/invite',
        call: (c) => c.invite(TOKEN, FIRM, CLIENT, 'person@example.com'),
      },
      {
        method: 'claim',
        hits: 'POST /v1/client-claims/accept',
        call: (c) =>
          c.claim({
            code: 'code-1',
            email: 'person@example.com',
            password: 'a synthetic phrase',
            acceptTerms: true,
            channel: 'web',
          }),
      },
    ],
  });
});

describe('identity-service: accountant profile, tier and the staff queue', () => {
  const profile = { displayName: 'Synthetic accountant' };
  defineClientSuite({
    name: 'HttpAccountantClient',
    contract: identity,
    make: () => new HttpAccountantClient(BASE),
    clientClass: HttpAccountantClient,
    helpers: ['call'],
    cases: [
      {
        method: 'myProfile',
        hits: 'GET /v1/users/me/accountant-profile',
        call: (c) => c.myProfile(TOKEN),
      },
      {
        method: 'submitProfile',
        hits: 'POST /v1/users/me/accountant-profile',
        call: (c) => c.submitProfile(TOKEN, profile),
      },
      {
        method: 'myAcceptances',
        hits: 'GET /v1/users/me/accountant-profile/acceptances',
        call: (c) => c.myAcceptances(TOKEN),
      },
      {
        method: 'accept',
        hits: 'POST /v1/users/me/accountant-profile/acceptances',
        call: (c) =>
          c.accept(TOKEN, {
            acceptances: [{ document: 'accountant-terms', version: '2026-12' }],
          }),
      },
      { method: 'myTier', hits: 'GET /v1/users/me/tier', call: (c) => c.myTier(TOKEN) },
      {
        method: 'upgradeTier',
        hits: 'POST /v1/users/me/tier/upgrade',
        call: (c) => c.upgradeTier(TOKEN, profile),
      },
      {
        method: 'downgradeTier',
        hits: 'POST /v1/users/me/tier/downgrade',
        call: (c) => c.downgradeTier(TOKEN),
      },
      {
        method: 'queue',
        hits: 'GET /v1/admin/accountants',
        call: (c) => c.queue(TOKEN, 'pending'),
      },
      {
        method: 'decide',
        hits: 'POST /v1/admin/accountants/{userId}/approve',
        call: (c) => c.decide(TOKEN, USER, 'approve', undefined),
      },
      {
        method: 'decide',
        hits: 'POST /v1/admin/accountants/{userId}/reject',
        call: (c) => c.decide(TOKEN, USER, 'reject', 'incomplete'),
      },
      {
        method: 'decide',
        hits: 'POST /v1/admin/accountants/{userId}/suspend',
        call: (c) => c.decide(TOKEN, USER, 'suspend', 'misconduct'),
      },
    ],
  });
});

const delegationClient = () =>
  new HttpIdentityDelegationClient(BASE, { clientId: 'bff', clientSecret: 'secret' });
const statusOf = (result: unknown, answer: { status: number }) => {
  expect((result as { status: number }).status).toBe(answer.status);
};

describe('identity-service: delegation and the token exchange', () => {
  defineClientSuite({
    name: 'HttpIdentityDelegationClient',
    contract: identity,
    make: delegationClient,
    clientClass: HttpIdentityDelegationClient,
    helpers: ['call', 'tokenRequest'],
    cases: [
      { method: 'list', hits: 'GET /v1/delegations', call: (c) => c.list(TOKEN) },
      {
        method: 'invite',
        hits: 'POST /v1/delegations/invitations',
        call: (c) =>
          c.invite(TOKEN, {
            email: 'person@example.com',
            scopes: ['case:read'],
            taxYears: [2026],
            lastDay: '2027-01-15',
          }),
      },
      {
        method: 'cancelInvitation',
        hits: 'DELETE /v1/delegations/invitations/{id}',
        call: (c) => c.cancelInvitation(TOKEN, OTHER),
      },
      {
        method: 'accept',
        hits: 'POST /v1/delegations/invitations/accept',
        call: (c) => c.accept(TOKEN, 'code-1'),
      },
      {
        method: 'revoke',
        hits: 'DELETE /v1/delegations/{id}',
        call: (c) => c.revoke(TOKEN, OTHER),
      },
      {
        method: 'exchange',
        hits: 'POST /oauth2/token',
        call: (c) => c.exchange('subject-token', OTHER),
        check: statusOf,
      },
      {
        method: 'exchangeCustodian',
        hits: 'POST /oauth2/token',
        call: (c) => c.exchangeCustodian('subject-token', CLIENT, FIRM),
        check: statusOf,
      },
    ],
  });
});

describe('identity-service: approval links, break-glass, admin accounts', () => {
  defineClientSuite({
    name: 'HttpIdentityApprovalLinksClient',
    contract: identity,
    make: () => new HttpIdentityApprovalLinksClient(BASE),
    clientClass: HttpIdentityApprovalLinksClient,
    helpers: ['linksPath'],
    cases: [
      {
        method: 'issue',
        hits: 'POST /v1/workspaces/{id}/clients/{taxpayerId}/approval-links',
        call: (c) =>
          c.issue(TOKEN, FIRM, CLIENT, { caseId: CASE, caseVersion: 3, preparationId: null }),
      },
      {
        method: 'list',
        hits: 'GET /v1/workspaces/{id}/clients/{taxpayerId}/approval-links',
        call: (c) => c.list(TOKEN, FIRM, CLIENT),
      },
      {
        method: 'step',
        hits: 'POST /v1/approval-links/open',
        call: (c) => c.step('open', { token: 'link-token' }),
      },
      {
        method: 'step',
        hits: 'POST /v1/approval-links/code',
        call: (c) => c.step('code', { token: 'link-token' }),
      },
      {
        method: 'step',
        hits: 'POST /v1/approval-links/verify',
        call: (c) => c.step('verify', { token: 'link-token', code: '123456' }),
      },
    ],
  });
  defineClientSuite({
    name: 'HttpBreakGlassClient',
    contract: identity,
    make: () => new HttpBreakGlassClient(BASE),
    clientClass: HttpBreakGlassClient,
    helpers: ['call'],
    cases: [
      {
        method: 'request',
        hits: 'POST /v1/admin/break-glass',
        call: (c) => c.request(TOKEN, { ticket: 'TICKET-1', reason: 'incident', userId: USER }),
      },
      { method: 'mine', hits: 'GET /v1/admin/break-glass/mine', call: (c) => c.mine(TOKEN) },
      { method: 'pending', hits: 'GET /v1/admin/break-glass', call: (c) => c.pending(TOKEN) },
      {
        method: 'decide',
        hits: 'POST /v1/admin/break-glass/{id}/approve',
        call: (c) => c.decide(TOKEN, OTHER, 'approve'),
      },
      {
        method: 'decide',
        hits: 'POST /v1/admin/break-glass/{id}/reject',
        call: (c) => c.decide(TOKEN, OTHER, 'reject'),
      },
      {
        method: 'open',
        hits: 'POST /v1/admin/break-glass/{id}/token',
        call: (c) => c.open(TOKEN, OTHER),
      },
      {
        method: 'end',
        hits: 'POST /v1/admin/break-glass/{id}/end',
        call: (c) => c.end(TOKEN, OTHER),
      },
    ],
  });
  const actions = ['lock', 'unlock', 'resend-verification', 'sign-out-everywhere'] as const;
  defineClientSuite({
    name: 'HttpIdentityAdminClient',
    contract: identity,
    make: () => new HttpIdentityAdminClient(BASE),
    clientClass: HttpIdentityAdminClient,
    helpers: ['call'],
    cases: [
      {
        method: 'findUsers',
        hits: 'GET /v1/admin/users',
        call: (c) => c.findUsers(TOKEN, 'person@example.com'),
      },
      ...actions.map((action) => ({
        method: 'userAction',
        hits: `POST /v1/admin/users/{id}/${action}`,
        call: (c: HttpIdentityAdminClient) => c.userAction(TOKEN, USER, action),
      })),
      {
        method: 'setRoles',
        hits: 'PUT /v1/admin/users/{id}/roles',
        call: (c) => c.setRoles(TOKEN, USER, ['TAX_USER']),
      },
      {
        method: 'sessions',
        hits: 'GET /v1/admin/users/{id}/sessions',
        call: (c) => c.sessions(TOKEN, USER),
      },
    ],
  });
});

describe('identity-service: public legal texts', () => {
  const markdown = {
    raw: '# Terms',
    contentType: 'text/markdown',
    headers: { etag: '"terms-bg-1"' },
  };
  defineClientSuite({
    name: 'HttpLegalClient',
    contract: identity,
    make: () => new HttpLegalClient(BASE),
    clientClass: HttpLegalClient,
    helpers: [],
    cases: [
      { method: 'index', hits: 'GET /v1/legal', call: (c) => c.index() },
      {
        method: 'document',
        hits: 'GET /v1/legal/{document}',
        raw: markdown,
        call: (c) => c.document('terms', 'bg', '"terms-bg-0"'),
        check: (result) =>
          expect((result as { status: number; markdown?: string }).markdown).toBe('# Terms'),
      },
    ],
  });
});

describe('filing-service: approval-link routes', () => {
  defineClientSuite({
    name: 'HttpFilingApprovalLinkClient',
    contract: 'filing.yaml',
    make: () => new HttpFilingApprovalLinkClient(BASE),
    clientClass: HttpFilingApprovalLinkClient,
    helpers: [],
    cases: [
      {
        method: 'linkedCase',
        hits: 'GET /v1/approval-link/case',
        call: (c) => c.linkedCase('approval-token'),
      },
      {
        method: 'decide',
        hits: 'POST /v1/approval-link/decision',
        call: (c) =>
          c.decide('approval-token', { decision: 'decline', reason: 'synthetic reason' }),
      },
    ],
  });
});
