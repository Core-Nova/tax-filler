// What the request schemas of the client portal and of a firm's public page accept, reject and change.
import { describe } from 'vitest';
import * as journey from '../../src/schemas/journey.js';
import * as portal from '../../src/schemas/portal.js';
import * as payments from '../../src/schemas/portalPayments.js';
import * as proposals from '../../src/schemas/portalProposals.js';
import * as publicPage from '../../src/schemas/publicPage.js';
import * as questionnaire from '../../src/schemas/questionnaire.js';
import * as returnPortal from '../../src/schemas/returnPortal.js';
import { pinSchemas } from './pin.js';
import { DAY, HASH, ID, ID2, INSTANT, MAIL } from './samples.js';

describe('portal', () => {
  pinSchemas(portal, {
    PortalIdParams: { id: ID },
    PortalItemParams: { id: ID, itemId: ID2 },
    ClientQuery: { client: ID },
    PageQuery: { cursor: 'c', limit: '10' },
    ClientPageQuery: { cursor: 'c', limit: '10', client: ID },
    EntityQuery: { entity: ID },
    DocumentQuery: { cursor: 'c', limit: '10', client: ID, q: 'x', entity: ID2 },
    InvoiceQuery: { cursor: 'c', limit: '10', client: ID, entity: ID2 },
    HomeQuery: { client: ID, entity: ID2 },
    FirmParams: { firmId: ID },
    UploadBody: { fileName: 'a.pdf', contentType: 'application/pdf', size: 10 },
    CompleteUploadBody: { fileId: ID },
    FeedbackBody: { score: 5, comment: 'x' },
    ApprovalAnswerBody: { answer: 'question', comment: 'x' },
    MessageBody: { threadId: ID, entityId: ID2, body: 'x' },
    LastEventId: '1700000000000-abc',
  });
  pinSchemas(payments, {
    SavePaymentMethodBody: { clientId: ID, kind: 'card' },
    ChargeBody: { paymentMethodId: ID },
  });
  pinSchemas(proposals, {
    AcceptProposalBody: {
      consent: true,
      signerName: 'Тест Тестова',
      contentHash: HASH,
      consumerInformationHash: HASH,
      expressRequest: { textVersion: '1' },
      withdrawalAcknowledgement: { textVersion: '1' },
    },
    WithdrawContractBody: { statementVersion: '1', consumerName: 'Тест Тестова' },
    DeclineProposalBody: { reason: 'x' },
  });
});

describe('journey and returns of a portal client', () => {
  pinSchemas(journey, {
    JourneyQuery: { client: ID, year: '2025' },
    ClientOnlyQuery: { client: ID },
    PoaParams: { id: ID },
    PoaApproveBody: { consent: true, signerName: 'Тест Тестова', contentHash: HASH },
    NewsConsentBody: { decision: 'given' },
    NoticesQuery: { limit: '10', before: INSTANT },
  });
  pinSchemas(questionnaire, {
    QuestionKey: 'rents_home',
    QuestionnaireQuery: { client: ID, year: '2025' },
    InterviewQuery: { client: ID, year: '2025', at: 'rents_home' },
    StartBody: { year: 2025, country: 'bg' },
    AnswerParams: { key: 'rents_home' },
    AnswerBody: { value: 'yes' },
    ClientParams: { id: ID },
  });
  pinSchemas(returnPortal, {
    LineParams: { id: ID, itemId: ID2 },
    ReturnQuery: { client: ID, year: '2025' },
    DontHaveBody: { note: 'x' },
    LaterBody: { until: DAY },
    AskBody: { body: 'x' },
    PaidBody: { paidOn: DAY },
    RejectBody: { code: 'other', note: 'x' },
  });
});

describe('public page', () => {
  pinSchemas(publicPage, {
    SlugParams: { slug: 'synthetic-firm' },
    FirmIdParams: { firmId: ID },
    SignUpBody: {
      email: MAIL,
      password: 'synthetic',
      displayName: 'Synthetic',
      acceptTerms: true,
      newsConsent: false,
    },
    JoinBody: { newsConsent: true },
  });
});
