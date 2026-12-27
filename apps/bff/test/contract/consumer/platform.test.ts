// Consumer contract: the BFF's clients of tax-engine, admin-service, audit-service, billing-service and
// notification-service (Q02).
import { describe } from 'vitest';
import { HttpAdminAuditClient } from '../../../src/clients/adminAudit.js';
import { HttpAdminFlagsClient } from '../../../src/clients/adminFlags.js';
import { HttpAdminPacksClient } from '../../../src/clients/adminPacks.js';
import { HttpAdminTemplatesClient } from '../../../src/clients/adminTemplates.js';
import { HttpAdminUsageClient } from '../../../src/clients/adminUsage.js';
import { HttpBillingSlotsClient } from '../../../src/clients/accountantWorkspaces.js';
import { HttpDataAccessClient } from '../../../src/clients/dataAccess.js';
import { HttpEstimateClient } from '../../../src/clients/estimate.js';
import {
  HttpAdminHelpSupportClient,
  HttpHelpSupportClient,
} from '../../../src/clients/helpSupport.js';
import { HttpJurisdictionsClient } from '../../../src/clients/jurisdictions.js';
import { HttpObligationsClient } from '../../../src/clients/obligations.js';
import { HttpAdvanceTaxClient } from '../../../src/clients/advanceTax.js';
import { HttpPackUiClient } from '../../../src/clients/packUi.js';
import { defineClientSuite } from './support.js';
import { BASE, CLIENT, FIRM, OTHER, TOKEN } from './ids.js';

describe('tax-engine', () => {
  defineClientSuite({
    name: 'HttpEstimateClient',
    contract: 'tax-engine.yaml',
    make: () => new HttpEstimateClient(BASE),
    clientClass: HttpEstimateClient,
    helpers: [],
    cases: [
      {
        method: 'estimate',
        hits: 'POST /v1/estimate',
        call: (c) => c.estimate({ taxYear: 2026, employmentIncome: '12000.00' }),
      },
    ],
  });
  defineClientSuite({
    name: 'HttpJurisdictionsClient',
    contract: 'tax-engine.yaml',
    make: () => new HttpJurisdictionsClient(BASE),
    clientClass: HttpJurisdictionsClient,
    helpers: [],
    cases: [{ method: 'list', hits: 'GET /v1/jurisdictions', call: (c) => c.list(TOKEN) }],
  });
  defineClientSuite({
    name: 'HttpPackUiClient',
    contract: 'tax-engine.yaml',
    make: () => new HttpPackUiClient(BASE),
    clientClass: HttpPackUiClient,
    helpers: [],
    cases: [
      { method: 'get', hits: 'GET /v1/{country}/{year}/ui', call: (c) => c.get(TOKEN, 'BG', 2026) },
    ],
  });
  defineClientSuite({
    name: 'HttpAdvanceTaxClient',
    contract: 'tax-engine.yaml',
    make: () => new HttpAdvanceTaxClient(BASE),
    clientClass: HttpAdvanceTaxClient,
    helpers: [],
    cases: [
      {
        method: 'layout',
        hits: 'GET /v1/{country}/{year}/advance-tax/layout',
        call: (c) => c.layout(TOKEN, { country: 'BG', year: 2026 }),
      },
      {
        method: 'compute',
        hits: 'POST /v1/{country}/{year}/advance-tax/compute',
        call: (c) =>
          c.compute(
            TOKEN,
            { country: 'BG', year: 2026 },
            { quarters: [{ quarter: 1, incomes: [{ kind: '306', amount: '1000.00' }] }] },
          ),
      },
    ],
  });
  defineClientSuite({
    name: 'HttpObligationsClient',
    contract: 'tax-engine.yaml',
    make: () => new HttpObligationsClient(BASE),
    clientClass: HttpObligationsClient,
    helpers: [],
    cases: [
      {
        method: 'questions',
        hits: 'GET /v1/{country}/{year}/obligation-questions',
        call: (c) => c.questions(TOKEN, { country: 'BG', year: 2026 }),
      },
      {
        method: 'obligations',
        hits: 'POST /v1/{country}/{year}/obligations',
        call: (c) =>
          c.obligations(
            TOKEN,
            { country: 'BG', year: 2026 },
            { asOf: '2027-01-10', answers: { resident: 'yes', work: ['employed'] } },
          ),
      },
    ],
  });
  defineClientSuite({
    name: 'HttpAdminPacksClient',
    contract: 'tax-engine.yaml',
    make: () => new HttpAdminPacksClient(BASE),
    clientClass: HttpAdminPacksClient,
    helpers: ['call'],
    cases: [
      { method: 'registry', hits: 'GET /v1/admin/packs', call: (c) => c.registry(TOKEN) },
      {
        method: 'publishReleased',
        hits: 'POST /v1/admin/packs/releases',
        call: (c) =>
          c.publishReleased(TOKEN, { country: 'BG', taxYear: 2026, packVersion: '1.0.0' }),
      },
      {
        method: 'publishUpload',
        hits: 'POST /v1/admin/packs/uploads',
        call: (c) => c.publishUpload(TOKEN, { bundle: 'c3ludGhldGljLWJ1bmRsZQ==' }),
      },
      {
        method: 'requestStatus',
        hits: 'POST /v1/admin/packs/{packId}/status',
        call: (c) => c.requestStatus(TOKEN, OTHER, { status: 'open' }),
      },
      {
        method: 'decide',
        hits: 'POST /v1/admin/packs/changes/{changeId}/approve',
        call: (c) => c.decide(TOKEN, OTHER, 'approve'),
      },
      {
        method: 'decide',
        hits: 'POST /v1/admin/packs/changes/{changeId}/reject',
        call: (c) => c.decide(TOKEN, OTHER, 'reject'),
      },
    ],
  });
});

describe('admin-service', () => {
  defineClientSuite({
    name: 'HttpAdminFlagsClient',
    contract: 'admin.yaml',
    make: () => new HttpAdminFlagsClient(BASE),
    clientClass: HttpAdminFlagsClient,
    helpers: ['call'],
    cases: [
      { method: 'list', hits: 'GET /v1/admin/flags', call: (c) => c.list(TOKEN, 'dev') },
      {
        method: 'update',
        hits: 'PUT /v1/admin/flags/{key}',
        call: (c) => c.update(TOKEN, 'tax.some_flag', 'dev', { enabled: true }),
      },
      {
        method: 'history',
        hits: 'GET /v1/admin/flags/{key}/history',
        call: (c) => c.history(TOKEN, 'tax.some_flag', 'dev'),
      },
      {
        method: 'evaluate',
        hits: 'GET /v1/admin/flags/{key}/evaluate',
        call: (c) => c.evaluate(TOKEN, 'tax.some_flag', 'subject=person-1&roles=TAX_USER'),
      },
    ],
  });
  defineClientSuite({
    name: 'HttpAdminUsageClient',
    contract: 'admin.yaml',
    make: () => new HttpAdminUsageClient(BASE),
    clientClass: HttpAdminUsageClient,
    helpers: ['call'],
    cases: [
      { method: 'summary', hits: 'GET /v1/usage/summary', call: (c) => c.summary(TOKEN) },
      {
        method: 'daily',
        hits: 'GET /v1/usage/daily',
        call: (c) => c.daily(TOKEN, { from: '2026-01-01', to: '2026-01-31', taxYear: 2026 }),
      },
      {
        method: 'funnel',
        hits: 'GET /v1/usage/funnel',
        call: (c) => c.funnel(TOKEN, { from: '2026-01-01', to: '2026-01-31' }),
      },
    ],
  });
});

describe('admin-service: help and support', () => {
  defineClientSuite({
    name: 'HttpHelpSupportClient',
    contract: 'admin.yaml',
    make: () => new HttpHelpSupportClient(BASE),
    clientClass: HttpHelpSupportClient,
    helpers: [],
    cases: [
      {
        method: 'articles',
        hits: 'GET /v1/help/articles',
        call: (c) => c.articles(TOKEN, 'bg', 'deadline'),
      },
      {
        method: 'article',
        hits: 'GET /v1/help/articles/{slug}',
        call: (c) => c.article(TOKEN, 'first-return', 'bg'),
      },
      { method: 'requests', hits: 'GET /v1/support/requests', call: (c) => c.requests(TOKEN) },
      {
        method: 'request',
        hits: 'GET /v1/support/requests/{id}',
        call: (c) => c.request(TOKEN, OTHER),
      },
      {
        method: 'createRequest',
        hits: 'POST /v1/support/requests',
        call: (c) => c.createRequest(TOKEN, { category: 'other', message: 'Synthetic text' }),
      },
    ],
  });
  defineClientSuite({
    name: 'HttpAdminHelpSupportClient',
    contract: 'admin.yaml',
    make: () => new HttpAdminHelpSupportClient(BASE),
    clientClass: HttpAdminHelpSupportClient,
    helpers: [],
    cases: [
      {
        method: 'allArticles',
        hits: 'GET /v1/admin/help/articles',
        call: (c) => c.allArticles(TOKEN),
      },
      {
        method: 'anyArticle',
        hits: 'GET /v1/admin/help/articles/{id}',
        call: (c) => c.anyArticle(TOKEN, OTHER),
      },
      {
        method: 'createArticle',
        hits: 'POST /v1/admin/help/articles',
        call: (c) =>
          c.createArticle(TOKEN, {
            slug: 'first-return',
            language: 'bg',
            category: 'filing',
            title: 'Title',
            body: 'Text',
          }),
      },
      {
        method: 'changeArticle',
        hits: 'PUT /v1/admin/help/articles/{id}',
        call: (c) =>
          c.changeArticle(TOKEN, OTHER, {
            slug: 'first-return',
            language: 'bg',
            category: 'filing',
            title: 'Title',
            body: 'Text',
          }),
      },
      {
        method: 'setArticleStatus',
        hits: 'POST /v1/admin/help/articles/{id}/publish',
        call: (c) => c.setArticleStatus(TOKEN, OTHER, 'publish'),
      },
      {
        method: 'setArticleStatus',
        hits: 'POST /v1/admin/help/articles/{id}/unpublish',
        call: (c) => c.setArticleStatus(TOKEN, OTHER, 'unpublish'),
      },
      {
        method: 'inbox',
        hits: 'GET /v1/admin/support/requests',
        call: (c) => c.inbox(TOKEN, 'open'),
      },
      {
        method: 'inboxRequest',
        hits: 'GET /v1/admin/support/requests/{id}',
        call: (c) => c.inboxRequest(TOKEN, OTHER),
      },
      {
        method: 'reply',
        hits: 'POST /v1/admin/support/requests/{id}/replies',
        call: (c) => c.reply(TOKEN, OTHER, { message: 'Synthetic reply' }),
      },
      {
        method: 'close',
        hits: 'POST /v1/admin/support/requests/{id}/close',
        call: (c) => c.close(TOKEN, OTHER),
      },
    ],
  });
});

describe('audit-service, billing-service, notification-service', () => {
  defineClientSuite({
    name: 'HttpAdminAuditClient',
    contract: 'audit.yaml',
    make: () => new HttpAdminAuditClient(BASE),
    clientClass: HttpAdminAuditClient,
    helpers: [],
    cases: [
      {
        method: 'staffActions',
        hits: 'GET /v1/audit/admin',
        call: (c) =>
          c.staffActions(TOKEN, {
            staffId: CLIENT,
            permission: 'flags.write',
            cursor: 'c1',
            limit: 20,
          }),
      },
    ],
  });
  defineClientSuite({
    name: 'HttpDataAccessClient',
    contract: 'audit.yaml',
    make: () => new HttpDataAccessClient(BASE),
    clientClass: HttpDataAccessClient,
    helpers: [],
    cases: [
      {
        method: 'list',
        hits: 'GET /v1/audit/me',
        call: (c) => c.list(TOKEN, { cursor: 'c1', limit: 20 }),
      },
    ],
  });
  defineClientSuite({
    name: 'HttpBillingSlotsClient',
    contract: 'billing.yaml',
    make: () => new HttpBillingSlotsClient(BASE),
    clientClass: HttpBillingSlotsClient,
    helpers: [],
    cases: [
      {
        method: 'slots',
        hits: 'GET /v1/workspaces/{id}/slots',
        call: (c) => c.slots(TOKEN, FIRM, { season: 2026, taxpayerId: CLIENT }),
      },
    ],
  });
  defineClientSuite({
    name: 'HttpAdminTemplatesClient',
    contract: 'notification.yaml',
    make: () => new HttpAdminTemplatesClient(BASE),
    clientClass: HttpAdminTemplatesClient,
    helpers: ['call'],
    cases: [
      { method: 'list', hits: 'GET /v1/admin/templates', call: (c) => c.list(TOKEN) },
      {
        method: 'preview',
        hits: 'GET /v1/admin/templates/{name}/{locale}',
        call: (c) => c.preview(TOKEN, 'welcome', 'bg'),
      },
      {
        method: 'testSend',
        hits: 'POST /v1/admin/templates/{name}/{locale}/test-send',
        call: (c) => c.testSend(TOKEN, 'welcome', 'bg'),
      },
    ],
  });
});
