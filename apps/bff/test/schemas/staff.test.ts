// What the request schemas of the admin panel and of accountants' workspaces accept, reject and change.
import { describe } from 'vitest';
import * as accountant from '../../src/schemas/accountant.js';
import * as workspaces from '../../src/schemas/accountantWorkspaces.js';
import * as admin from '../../src/schemas/admin.js';
import * as packs from '../../src/schemas/adminPacks.js';
import * as refunds from '../../src/schemas/adminRefunds.js';
import * as templates from '../../src/schemas/adminTemplates.js';
import * as breakGlass from '../../src/schemas/breakGlass.js';
import { pinSchemas } from './pin.js';
import { DAY, ID, ID2, INSTANT, MAIL } from './samples.js';

describe('admin panel', () => {
  pinSchemas(admin, {
    EnvironmentQuery: { environment: 'dev' },
    FlagKeyParam: { key: 'area.behaviour' },
    UserIdParam: { id: 'u_1' },
    UserActionParam: { id: 'u_1', action: 'lock' },
    EmailQuery: { email: MAIL },
    FlagRuleBody: {
      everyone: false,
      percentage: 10,
      allowList: ['a'],
      roles: ['ADMIN'],
      variant: 'b',
    },
    RolesBody: { roles: ['ADMIN'] },
    EvaluateQuery: { subject: 's', roles: 'ADMIN' },
    UsageRangeQuery: { from: '2026-01-01', to: DAY, taxYear: '2025' },
  });
  pinSchemas(packs, {
    PublishReleasedBody: {
      country: 'BG',
      taxYear: 2025,
      packVersion: '1.0.0',
      opensAt: INSTANT,
      closesAt: null,
    },
    PublishUploadBody: { bundle: 'UEsDBA==', opensAt: INSTANT },
    PackStatusBody: { status: 'open', opensAt: INSTANT, closesAt: INSTANT },
    PackIdParam: { packId: ID },
    PackDecisionParams: { changeId: ID, decision: 'approve' },
  });
  pinSchemas(refunds, {
    RefundPageQuery: { cursor: 'c', limit: '10' },
    AccountParams: { accountId: ID },
    PurchaseParams: { accountId: ID, id: ID2 },
    RefundPaymentBody: { reference: 'ref-1' },
  });
  pinSchemas(templates, {
    TemplateParams: { name: 'verify_email', locale: 'bg' },
    StaffActionsQuery: { staffId: 's', permission: 'plans.refunds', cursor: 'c', limit: '10' },
  });
  pinSchemas(breakGlass, {
    BreakGlassRequestBody: { userId: ID, reason: 'incident', ticket: 'T-1' },
    BreakGlassIdParam: { id: ID },
    BreakGlassDecisionParams: { id: ID, decision: 'approve' },
    BreakGlassCaseParams: { id: ID, caseId: ID2 },
  });
});

describe('accountants', () => {
  pinSchemas(accountant, {
    AccountantStatusQuery: { status: 'pending' },
    AccountantDecisionParams: { userId: ID, decision: 'approve' },
    AccountantDecisionBody: { reason: 'other' },
    AccountantApplicationBody: {
      displayName: 'Synthetic Ltd',
      registrationNumber: '0001',
      acceptances: [{ document: 'accountant_terms', version: '1' }],
    },
  });
  pinSchemas(workspaces, {
    WorkspaceParams: { id: ID },
    ClientParams: { id: ID, taxpayerId: ID2 },
    SlotsQuery: { season: '2025', taxpayerId: ID },
    CreateClientBody: { displayName: 'Synthetic', email: MAIL },
    InviteClientBody: { email: MAIL },
    EmptyBody: {},
    ClientClaimBody: { code: 'c', email: MAIL, password: 'synthetic', acceptTerms: true },
  });
});
