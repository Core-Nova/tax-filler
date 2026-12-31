// Consumer contract: the BFF's clients of filing-service (cases, interview, documents, details, history, corrections,
// document requests, the break-glass reads), against contracts/openapi/filing.yaml (Q02).
import { describe } from 'vitest';
import { HttpBreakGlassReader } from '../../../src/clients/breakGlass.js';
import { HttpCaseDeletionClient } from '../../../src/clients/caseDeletion.js';
import { HttpCaseHistoryClient } from '../../../src/clients/caseHistory.js';
import { HttpCorrectionsClient } from '../../../src/clients/corrections.js';
import { HttpDocumentRequestClient } from '../../../src/clients/documentRequests.js';
import { HttpFinishFilingClient } from '../../../src/clients/finishFiling.js';
import { HttpFilingClient } from '../../../src/upstream.js';
import { defineClientSuite } from './support.js';
import { BASE, CASE, DOC, ITEM, OTHER, TOKEN } from './ids.js';

const filing = 'filing.yaml';
const IF_MATCH = '"7"';

describe('filing-service: the taxpayer flow client', () => {
  defineClientSuite({
    name: 'HttpFilingClient',
    contract: filing,
    make: () => new HttpFilingClient(BASE),
    clientClass: HttpFilingClient,
    helpers: ['call'],
    cases: [
      {
        method: 'createCase',
        hits: 'POST /v1/cases',
        call: (c) => c.createCase(TOKEN, { country: 'BG', taxYear: 2026 }),
      },
      { method: 'listCases', hits: 'GET /v1/cases', call: (c) => c.listCases(TOKEN) },
      {
        method: 'interview',
        hits: 'GET /v1/cases/{id}/interview',
        call: (c) => c.interview(TOKEN, CASE, 'S1', 'block'),
      },
      {
        method: 'answer',
        hits: 'PUT /v1/cases/{id}/answers/{key}',
        call: (c) => c.answer(TOKEN, CASE, 'S1', 'yes', { ifMatch: IF_MATCH, view: 'block' }),
      },
      { method: 'getCase', hits: 'GET /v1/cases/{id}', call: (c) => c.getCase(TOKEN, CASE) },
      {
        method: 'requiredDocuments',
        hits: 'GET /v1/cases/{id}/documents/required',
        call: (c) => c.requiredDocuments(TOKEN, CASE),
      },
      {
        method: 'caseDocuments',
        hits: 'GET /v1/cases/{id}/documents',
        call: (c) => c.caseDocuments(TOKEN, CASE),
      },
      {
        method: 'proposal',
        hits: 'GET /v1/cases/{id}/proposals/{documentId}',
        call: (c) => c.proposal(TOKEN, CASE, DOC),
      },
      {
        method: 'confirm',
        hits: 'POST /v1/cases/{id}/proposals/{documentId}/confirm',
        call: (c) => c.confirm(TOKEN, CASE, DOC, { amount: '10.00' }, IF_MATCH),
      },
      {
        method: 'manual',
        hits: 'POST /v1/cases/{id}/documents/{documentId}/manual',
        call: (c) => c.manual(TOKEN, CASE, DOC, { docType: 'EMPLOYER_CERTIFICATE', fields: {} }),
      },
      {
        method: 'placeDocument',
        hits: 'PUT /v1/cases/{id}/documents/{documentId}/placement',
        call: (c) => c.placeDocument(TOKEN, CASE, DOC, 'sb_45_1'),
      },
      {
        method: 'documentFields',
        hits: 'GET /v1/cases/{id}/documents/fields/{docType}',
        call: (c) => c.documentFields(TOKEN, CASE, 'EMPLOYER_CERTIFICATE'),
      },
      {
        method: 'documentValues',
        hits: 'GET /v1/cases/{id}/documents/{documentId}/values',
        call: (c) => c.documentValues(TOKEN, CASE, DOC),
      },
      {
        method: 'removeDocument',
        hits: 'DELETE /v1/cases/{id}/documents/{documentId}',
        call: (c) => c.removeDocument(TOKEN, CASE, DOC, IF_MATCH),
      },
    ],
  });
});

describe('filing-service: finish reads and writes', () => {
  defineClientSuite({
    name: 'HttpFinishFilingClient',
    contract: filing,
    make: () => new HttpFinishFilingClient(BASE),
    clientClass: HttpFinishFilingClient,
    helpers: ['call'],
    cases: [
      { method: 'listCases', hits: 'GET /v1/cases', call: (c) => c.listCases(TOKEN) },
      {
        method: 'interview',
        hits: 'GET /v1/cases/{id}/interview',
        call: (c) => c.interview(TOKEN, CASE),
      },
      { method: 'getCase', hits: 'GET /v1/cases/{id}', call: (c) => c.getCase(TOKEN, CASE) },
      {
        method: 'details',
        hits: 'GET /v1/cases/{id}/details',
        call: (c) => c.details(TOKEN, CASE, true),
      },
      {
        method: 'putDetails',
        hits: 'PUT /v1/cases/{id}/details',
        call: (c) => c.putDetails(TOKEN, CASE, { fullName: 'Synthetic Person' }, IF_MATCH),
      },
      {
        method: 'computation',
        hits: 'GET /v1/cases/{id}/computation',
        call: (c) => c.computation(TOKEN, CASE),
      },
      {
        method: 'missing',
        hits: 'GET /v1/cases/{id}/missing',
        call: (c) => c.missing(TOKEN, CASE),
      },
      {
        method: 'caseDocuments',
        hits: 'GET /v1/cases/{id}/documents',
        call: (c) => c.caseDocuments(TOKEN, CASE),
      },
      {
        method: 'transition',
        hits: 'POST /v1/cases/{id}/transitions',
        call: (c) => c.transition(TOKEN, CASE, 'ready_for_review', IF_MATCH, 'synthetic note'),
      },
    ],
  });
});

describe('filing-service: history, corrections, document requests, break-glass reads', () => {
  defineClientSuite({
    name: 'HttpCaseHistoryClient',
    contract: filing,
    make: () => new HttpCaseHistoryClient(BASE),
    clientClass: HttpCaseHistoryClient,
    helpers: ['call'],
    cases: [
      {
        method: 'history',
        hits: 'GET /v1/cases/{id}/history',
        call: (c) => c.history(TOKEN, CASE),
      },
      {
        method: 'compare',
        hits: 'GET /v1/cases/{id}/versions/{from}/compare/{to}',
        call: (c) => c.compare(TOKEN, CASE, 2, 5),
      },
      {
        method: 'restore',
        hits: 'POST /v1/cases/{id}/restore',
        call: (c) => c.restore(TOKEN, CASE, { version: 2 }, IF_MATCH),
      },
    ],
  });
  defineClientSuite({
    name: 'HttpCaseDeletionClient',
    contract: filing,
    make: () => new HttpCaseDeletionClient(BASE),
    clientClass: HttpCaseDeletionClient,
    helpers: [],
    cases: [
      {
        method: 'remove',
        hits: 'DELETE /v1/cases/{id}',
        call: (c) => c.remove(TOKEN, CASE, IF_MATCH),
      },
    ],
  });
  defineClientSuite({
    name: 'HttpCorrectionsClient',
    contract: filing,
    make: () => new HttpCorrectionsClient(BASE),
    clientClass: HttpCorrectionsClient,
    helpers: [],
    cases: [
      {
        method: 'start',
        hits: 'POST /v1/cases/{id}/corrections',
        call: (c) => c.start(TOKEN, CASE),
      },
      { method: 'state', hits: 'GET /v1/cases/{id}/correction', call: (c) => c.state(TOKEN, CASE) },
    ],
  });
  defineClientSuite({
    name: 'HttpDocumentRequestClient',
    contract: filing,
    make: () => new HttpDocumentRequestClient(BASE),
    clientClass: HttpDocumentRequestClient,
    helpers: ['call'],
    cases: [
      {
        method: 'list',
        hits: 'GET /v1/cases/{id}/document-requests',
        call: (c) => c.list(TOKEN, CASE),
      },
      {
        method: 'create',
        hits: 'POST /v1/cases/{id}/document-requests',
        call: (c) => c.create(TOKEN, CASE, { items: [{ docType: 'employer_certificate' }] }),
      },
      {
        method: 'dismiss',
        hits: 'POST /v1/cases/{id}/document-requests/{requestId}/items/{itemId}/dismiss',
        call: (c) =>
          c.dismiss(
            TOKEN,
            { caseId: CASE, requestId: OTHER, itemId: ITEM },
            { reason: 'not_applicable' },
          ),
      },
      {
        method: 'cancel',
        hits: 'POST /v1/cases/{id}/document-requests/{requestId}/cancel',
        call: (c) => c.cancel(TOKEN, CASE, OTHER),
      },
    ],
  });
  defineClientSuite({
    name: 'HttpBreakGlassReader',
    contract: filing,
    make: () => new HttpBreakGlassReader(BASE),
    clientClass: HttpBreakGlassReader,
    helpers: ['get'],
    cases: [
      { method: 'cases', hits: 'GET /v1/cases', call: (c) => c.cases(TOKEN) },
      { method: 'getCase', hits: 'GET /v1/cases/{id}', call: (c) => c.getCase(TOKEN, CASE) },
      {
        method: 'answers',
        hits: 'GET /v1/cases/{id}/answers',
        call: (c) => c.answers(TOKEN, CASE),
      },
      {
        method: 'documents',
        hits: 'GET /v1/cases/{id}/documents',
        call: (c) => c.documents(TOKEN, CASE),
      },
    ],
  });
});
