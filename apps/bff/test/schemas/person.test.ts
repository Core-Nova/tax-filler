// What the request schemas of the person's own account, returns and plans accept, reject and change.
import { describe } from 'vitest';
import * as account from '../../src/schemas/account.js';
import * as advanceTax from '../../src/schemas/advanceTax.js';
import * as analytics from '../../src/schemas/analytics.js';
import * as approvalLinks from '../../src/schemas/approvalLinks.js';
import * as caseHistory from '../../src/schemas/caseHistory.js';
import * as delegation from '../../src/schemas/delegation.js';
import * as documentRequests from '../../src/schemas/documentRequests.js';
import * as emailPreferences from '../../src/schemas/emailPreferences.js';
import * as estimate from '../../src/schemas/estimate.js';
import * as finish from '../../src/schemas/finish.js';
import * as helpSupport from '../../src/schemas/helpSupport.js';
import * as legalAcceptance from '../../src/schemas/legalAcceptance.js';
import * as obligations from '../../src/schemas/obligations.js';
import * as plans from '../../src/schemas/plans.js';
import * as textPreferences from '../../src/schemas/textPreferences.js';
import { pinSchemas } from './pin.js';
import { DAY, ID, ID2, MAIL } from './samples.js';

const LINK = 'aB3_'.repeat(16);
const CHILD = {
  firstName: 'Тест',
  birthDate: '2015-01-02',
  notInStateCare: true,
  disabilityDecision: { number: '1', date: DAY, validUntil: DAY },
  otherParent: { firstName: 'Тест' },
};

describe('account', () => {
  pinSchemas(account, {
    DataAccessQuery: { cursor: 'c1', limit: '20' },
    SessionParams: { id: 's1' },
    DeleteAccountBody: { password: 'synthetic' },
    ReauthenticateBody: { password: 'synthetic' },
    AppReturnBody: { returnTo: 'app://back', state: 'a'.repeat(32) },
    ChangePasswordBody: { newPassword: 'synthetic' },
    EmailChangeBody: { email: MAIL },
    EmailChangeConfirmBody: { token: 'abc-_1' },
    ConsentBody: { purpose: 'news', version: '1', decision: 'given' },
    PhoneBody: { number: '+359000000000' },
    PhoneCodeBody: { code: '123456' },
  });
});

describe('estimates and obligations', () => {
  pinSchemas(advanceTax, {
    AdvanceTaxBody: {
      quarters: [
        {
          quarter: 1,
          incomes: [
            { kind: 'rent', amount: '10.50', payerWithholds: true, withheld: '1', ref: 'r-1' },
          ],
          contributions: '5',
          paid: '0',
        },
      ],
    },
  });
  pinSchemas(estimate, {
    EstimateBody: {
      taxYear: 2025,
      country: 'bg',
      employmentTaxable: '100.50',
      children: 2,
    },
  });
  pinSchemas(obligations, {
    ObligationsPath: { country: 'BG', year: '2025' },
    ObligationsBody: { asOf: DAY, answers: { rents_home: 'yes', kinds: ['a', 'b'] } },
  });
});

describe('returns', () => {
  pinSchemas(approvalLinks, {
    LinkToken: LINK,
    LinkTokenBody: { token: LINK },
    LinkVerifyBody: { token: LINK, code: '123456' },
    LinkDecisionBody: { decision: 'decline', reason: 'wrong year' },
    SendLinkBody: {},
  });
  pinSchemas(caseHistory, {
    CompareParams: { id: ID, from: '0', to: '12' },
    RestoreBody: { version: 3 },
  });
  pinSchemas(documentRequests, {
    RequestParams: { id: ID, requestId: ID2 },
    RequestItemParams: { id: ID, requestId: ID2, itemId: ID },
    CreateDocumentRequestBody: { items: [{ docType: 'employer_certificate', note: 'page 2' }] },
    DismissItemBody: { reason: 'other' },
  });
  pinSchemas(finish, {
    CaseParams: { id: ID },
    PreparationParams: { id: ID, preparationId: ID2 },
    RevealQuery: { reveal: 'egn' },
    InlineQuery: { inline: '1' },
    PutDetailsBody: {
      firstName: 'Тест',
      email: null,
      details: { 'bank.name': 'x', count: 2 },
      children: [CHILD],
      spouse: { firstName: 'Тест', loanSignedBy: 'both' },
      repairedHome: { region: 'x', postcode: '1000' },
    },
    PrepareBody: { acknowledged: ['code_a'] },
    SendBackBody: { note: 'x' },
  });
});

describe('accountants, plans and support', () => {
  pinSchemas(delegation, {
    InvitationBody: {
      email: MAIL,
      scopes: ['case:read'],
      taxYears: [2025],
      countries: ['BG'],
      lastDay: DAY,
    },
    AcceptBody: { code: 'abc' },
    IdParams: { id: ID },
    GrantParams: { grantId: ID },
  });
  pinSchemas(legalAcceptance, {
    AcceptedDocuments: [{ document: 'accountant_terms', version: '1' }],
    AcceptanceRequestBody: { acceptances: [{ document: 'dpa', version: '1' }] },
  });
  pinSchemas(plans, {
    PlanPurchaseBody: {
      planKey: 'one_return',
      termsVersion: '1.0',
      expressRequest: { textVersion: '1' },
      withdrawalAcknowledgement: { textVersion: '1' },
      taxYear: 2025,
      country: 'BG',
    },
    PlanWithdrawalBody: { statementVersion: '1', consumerName: 'Тест Тестова' },
    PlanParams: { id: ID },
    PlanTermsParams: { key: 'one_return', version: '1.0' },
    PlanLanguageQuery: { language: 'bg' },
    IdempotencyKeyHeader: ID,
  });
  pinSchemas(helpSupport, {
    HelpLanguage: 'bg',
    HelpListQuery: { lang: 'bg', q: 'rent' },
    HelpLanguageQuery: { lang: 'en' },
    SlugParams: { slug: 'how-to' },
    IdParams: { id: ID },
    NewSupportRequestBody: { category: 'other', message: 'text' },
    SupportReplyBody: { message: 'text' },
    InboxQuery: { status: 'open' },
    ArticleChangeBody: { category: 'other', title: 't', body: 'b' },
    NewArticleBody: { category: 'other', title: 't', body: 'b', slug: 'how-to', language: 'bg' },
  });
});

describe('preferences and page views', () => {
  pinSchemas(emailPreferences, {
    EmailPreferencesBody: { settings: [{ category: 'news', enabled: true }] },
  });
  pinSchemas(textPreferences, { TextSettingsBody: { viberOptIn: true, stopped: false } });
  pinSchemas(analytics, { PageViewBody: { route: '/cases/[id]' } });
});
