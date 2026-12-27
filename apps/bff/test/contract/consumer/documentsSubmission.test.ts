// Consumer contract: the BFF's clients of document-service and submission-service (Q02).
import { describe, expect } from 'vitest';
import type { Readable } from 'node:stream';
import { HttpDocumentTypesClient } from '../../../src/clients/documentTypes.js';
import { HttpSubmissionClient } from '../../../src/clients/submission.js';
import { HttpDocumentClient } from '../../../src/upstream.js';
import { defineClientSuite } from './support.js';
import { BASE, CASE, DOC, TOKEN } from './ids.js';

describe('document-service', () => {
  defineClientSuite({
    name: 'HttpDocumentTypesClient',
    contract: 'document.yaml',
    make: () => new HttpDocumentTypesClient(BASE),
    clientClass: HttpDocumentTypesClient,
    helpers: [],
    cases: [{ method: 'registry', hits: 'GET /v1/document-types', call: (c) => c.registry(TOKEN) }],
  });
  defineClientSuite({
    name: 'HttpDocumentClient',
    contract: 'document.yaml',
    make: () => new HttpDocumentClient(BASE),
    clientClass: HttpDocumentClient,
    helpers: ['json'],
    cases: [
      { method: 'list', hits: 'GET /v1/documents', call: (c) => c.list(TOKEN, CASE) },
      {
        method: 'create',
        hits: 'POST /v1/documents',
        call: (c) =>
          c.create(TOKEN, {
            caseId: CASE,
            taxYear: 2026,
            typeHint: 'employer_certificate',
            contentType: 'application/pdf',
            size: 1024,
            filename: 'certificate.pdf',
          }),
      },
      {
        method: 'complete',
        hits: 'POST /v1/documents/{documentId}/complete',
        call: (c) => c.complete(TOKEN, DOC),
      },
      { method: 'get', hits: 'GET /v1/documents/{documentId}', call: (c) => c.get(TOKEN, DOC) },
      {
        method: 'remove',
        hits: 'DELETE /v1/documents/{documentId}',
        call: (c) => c.remove(TOKEN, DOC),
      },
      {
        method: 'text',
        hits: 'GET /v1/documents/{documentId}/text',
        call: (c) => c.text(TOKEN, DOC),
      },
      {
        method: 'pageImage',
        hits: 'GET /v1/documents/{documentId}/pages/{page}.png',
        raw: { raw: new Uint8Array([137, 80, 78, 71]), contentType: 'image/png' },
        call: (c) => c.pageImage(TOKEN, DOC, 1),
        check: (result) => {
          const got = result as { status: number; contentType: string; body: Buffer };
          expect([got.status, got.contentType, got.body.length]).toEqual([200, 'image/png', 4]);
        },
      },
    ],
  });
});

describe('submission-service', () => {
  defineClientSuite({
    name: 'HttpSubmissionClient',
    contract: 'submission.yaml',
    make: () => new HttpSubmissionClient(BASE),
    clientClass: HttpSubmissionClient,
    helpers: ['json'],
    cases: [
      { method: 'list', hits: 'GET /v1/preparations', call: (c) => c.list(TOKEN, CASE) },
      {
        method: 'create',
        hits: 'POST /v1/preparations',
        call: (c) => c.create(TOKEN, { caseId: CASE, caseVersion: 7 }, 'key-0001'),
      },
      { method: 'get', hits: 'GET /v1/preparations/{id}', call: (c) => c.get(TOKEN, DOC) },
      {
        method: 'pdf',
        hits: 'GET /v1/preparations/{id}/form.pdf',
        raw: { raw: '%PDF-1.7 synthetic', contentType: 'application/pdf' },
        call: (c) => c.pdf(TOKEN, DOC),
        check: (result) => {
          const got = result as { status: number; contentType: string; stream: Readable };
          expect([got.status, got.contentType]).toEqual([200, 'application/pdf']);
          got.stream.destroy();
        },
      },
    ],
  });
});
