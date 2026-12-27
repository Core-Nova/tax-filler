import { downstreamFetch } from './clients/downstream.js';

/** Result of a call to an internal service: the status and the parsed JSON body, if any. */
export interface UpstreamResponse {
  status: number;
  body: unknown;
  /** The upstream `ETag`, when it sent one (the firm record and firm settings routes pass it on). */
  etag?: string;
  /** A file the service streamed (the CSV of a report, AF36): its bytes kept as sent, the byte order mark included. */
  file?: { contentType: string; disposition: string; bytes: Buffer };
}

/** What goes with an answer besides its value: the If-Match header and the optional page view. */
export interface AnswerOptions {
  ifMatch: string | undefined;
  /** `block`: the response carries the desktop block page. */
  view?: 'block';
}

/** What a person asks for when starting a return: the country and the tax year, each optional. */
export interface CaseOpening {
  country?: string;
  taxYear?: number;
}

/** Calls to filing-service on behalf of the signed-in user. An interface so tests can fake it. */
export interface FilingClient {
  /** Both fields optional: a missing one is the pack registry's default (CY09, CY17). */
  createCase(token: string, request: CaseOpening): Promise<UpstreamResponse>;
  listCases(token: string): Promise<UpstreamResponse>;
  interview(token: string, caseId: string, at?: string, view?: 'block'): Promise<UpstreamResponse>;
  answer(
    token: string,
    caseId: string,
    key: string,
    value: unknown,
    options: AnswerOptions,
  ): Promise<UpstreamResponse>;
  getCase(token: string, caseId: string): Promise<UpstreamResponse>;
  requiredDocuments(token: string, caseId: string): Promise<UpstreamResponse>;
  /** The case's documents by source (scanned or typed by hand) with status and warnings. */
  caseDocuments(token: string, caseId: string): Promise<UpstreamResponse>;
  proposal(token: string, caseId: string, documentId: string): Promise<UpstreamResponse>;
  confirm(
    token: string,
    caseId: string,
    documentId: string,
    fields: Record<string, unknown>,
    ifMatch: string | undefined,
  ): Promise<UpstreamResponse>;
  manual(
    token: string,
    caseId: string,
    documentId: string,
    body: { docType: string; fields: Record<string, unknown> },
  ): Promise<UpstreamResponse>;
  /** TX21: the person keeps a document under this type, or moves it to it, whatever the scanner read. */
  placeDocument(
    token: string,
    caseId: string,
    documentId: string,
    docType: string,
  ): Promise<UpstreamResponse>;
  /** Labels, types and choices of the fields of a document type (to type a document by hand). */
  documentFields(token: string, caseId: string, docType: string): Promise<UpstreamResponse>;
  /** The values stored for one document, to edit them. */
  documentValues(token: string, caseId: string, documentId: string): Promise<UpstreamResponse>;
  /** Removes the stored values (and proposal) of one document; moves the case version. */
  removeDocument(
    token: string,
    caseId: string,
    documentId: string,
    ifMatch: string | undefined,
  ): Promise<UpstreamResponse>;
}

/** What the BFF sends document-service when registering an upload. */
export interface CreateDocumentRequest {
  caseId: string;
  taxYear: number;
  typeHint?: string;
  contentType: string;
  size: number;
  filename: string;
}

/** A binary answer (the page image). `body` is the bytes when status is 200. */
export interface BinaryResponse {
  status: number;
  contentType?: string;
  body: Buffer | unknown;
}

/** Calls to document-service on behalf of the signed-in user. */
export interface DocumentClient {
  list(token: string, caseId: string): Promise<UpstreamResponse>;
  create(token: string, body: CreateDocumentRequest): Promise<UpstreamResponse>;
  complete(token: string, documentId: string): Promise<UpstreamResponse>;
  get(token: string, documentId: string): Promise<UpstreamResponse>;
  remove(token: string, documentId: string): Promise<UpstreamResponse>;
  /** The text and values the scan read (K27). */
  text(token: string, documentId: string): Promise<UpstreamResponse>;
  pageImage(token: string, documentId: string, page: number): Promise<BinaryResponse>;
}

/** Where a request goes and how long it may take. */
interface SendTarget {
  baseUrl: string;
  timeoutMs: number;
}

/** The optional parts of a request. */
interface SendOptions {
  body?: unknown;
  extraHeaders?: Record<string, string>;
  accept?: string;
}

async function send(
  target: SendTarget,
  token: string,
  method: string,
  path: string,
  options: SendOptions = {},
): Promise<Response> {
  const { baseUrl, timeoutMs } = target;
  const { body, extraHeaders = {}, accept = 'application/json' } = options;
  const headers: Record<string, string> = {
    authorization: `Bearer ${token}`,
    accept,
    ...extraHeaders,
  };
  if (body !== undefined) headers['content-type'] = 'application/json';
  return downstreamFetch(
    new URL(path, baseUrl),
    {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    },
    { timeoutMs },
  );
}

async function readJson(res: Response): Promise<UpstreamResponse> {
  const text = await res.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    parsed = undefined;
  }
  return { status: res.status, body: parsed };
}

export class HttpDocumentClient implements DocumentClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 4000,
  ) {}

  list(token: string, caseId: string) {
    return this.json(token, 'GET', `/v1/documents?caseId=${encodeURIComponent(caseId)}`);
  }
  create(token: string, body: CreateDocumentRequest) {
    return this.json(token, 'POST', '/v1/documents', body);
  }
  complete(token: string, documentId: string) {
    return this.json(token, 'POST', `/v1/documents/${encodeURIComponent(documentId)}/complete`);
  }
  get(token: string, documentId: string) {
    return this.json(token, 'GET', `/v1/documents/${encodeURIComponent(documentId)}`);
  }
  remove(token: string, documentId: string) {
    return this.json(token, 'DELETE', `/v1/documents/${encodeURIComponent(documentId)}`);
  }
  text(token: string, documentId: string) {
    return this.json(token, 'GET', `/v1/documents/${encodeURIComponent(documentId)}/text`);
  }
  async pageImage(token: string, documentId: string, page: number): Promise<BinaryResponse> {
    const res = await send(
      { baseUrl: this.baseUrl, timeoutMs: this.timeoutMs },
      token,
      'GET',
      `/v1/documents/${encodeURIComponent(documentId)}/pages/${page}.png`,
      { accept: 'image/png' },
    );
    if (res.status !== 200) return readJson(res);
    return {
      status: 200,
      contentType: res.headers.get('content-type') ?? 'image/png',
      body: Buffer.from(await res.arrayBuffer()),
    };
  }

  private async json(token: string, method: string, path: string, body?: unknown) {
    return readJson(
      await send({ baseUrl: this.baseUrl, timeoutMs: this.timeoutMs }, token, method, path, {
        body,
      }),
    );
  }
}

export class HttpFilingClient implements FilingClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 4000,
  ) {}

  createCase(token: string, request: CaseOpening) {
    return this.call(token, 'POST', '/v1/cases', request);
  }
  listCases(token: string) {
    return this.call(token, 'GET', '/v1/cases');
  }
  interview(token: string, caseId: string, at?: string, view?: 'block') {
    const params = new URLSearchParams();
    if (at) params.set('at', at);
    if (view) params.set('view', view);
    const query = params.size > 0 ? `?${params.toString()}` : '';
    return this.call(token, 'GET', `/v1/cases/${encodeURIComponent(caseId)}/interview${query}`);
  }
  answer(token: string, caseId: string, key: string, value: unknown, options: AnswerOptions) {
    const { ifMatch, view } = options;
    const query = view ? `?view=${view}` : '';
    return this.call(
      token,
      'PUT',
      `/v1/cases/${encodeURIComponent(caseId)}/answers/${encodeURIComponent(key)}${query}`,
      { value },
      ifMatch ? { 'if-match': ifMatch } : {},
    );
  }

  getCase(token: string, caseId: string) {
    return this.call(token, 'GET', `/v1/cases/${encodeURIComponent(caseId)}`);
  }
  requiredDocuments(token: string, caseId: string) {
    return this.call(token, 'GET', `/v1/cases/${encodeURIComponent(caseId)}/documents/required`);
  }
  caseDocuments(token: string, caseId: string) {
    return this.call(token, 'GET', `/v1/cases/${encodeURIComponent(caseId)}/documents`);
  }
  proposal(token: string, caseId: string, documentId: string) {
    return this.call(
      token,
      'GET',
      `/v1/cases/${encodeURIComponent(caseId)}/proposals/${encodeURIComponent(documentId)}`,
    );
  }
  confirm(
    token: string,
    caseId: string,
    documentId: string,
    fields: Record<string, unknown>,
    ifMatch: string | undefined,
  ) {
    return this.call(
      token,
      'POST',
      `/v1/cases/${encodeURIComponent(caseId)}/proposals/${encodeURIComponent(documentId)}/confirm`,
      { fields },
      ifMatch ? { 'if-match': ifMatch } : {},
    );
  }
  manual(
    token: string,
    caseId: string,
    documentId: string,
    body: { docType: string; fields: Record<string, unknown> },
  ) {
    return this.call(
      token,
      'POST',
      `/v1/cases/${encodeURIComponent(caseId)}/documents/${encodeURIComponent(documentId)}/manual`,
      body,
    );
  }
  placeDocument(token: string, caseId: string, documentId: string, docType: string) {
    return this.call(
      token,
      'PUT',
      `/v1/cases/${encodeURIComponent(caseId)}/documents/${encodeURIComponent(documentId)}/placement`,
      { docType },
    );
  }
  documentFields(token: string, caseId: string, docType: string) {
    return this.call(
      token,
      'GET',
      `/v1/cases/${encodeURIComponent(caseId)}/documents/fields/${encodeURIComponent(docType)}`,
    );
  }
  documentValues(token: string, caseId: string, documentId: string) {
    return this.call(
      token,
      'GET',
      `/v1/cases/${encodeURIComponent(caseId)}/documents/${encodeURIComponent(documentId)}/values`,
    );
  }
  removeDocument(token: string, caseId: string, documentId: string, ifMatch: string | undefined) {
    return this.call(
      token,
      'DELETE',
      `/v1/cases/${encodeURIComponent(caseId)}/documents/${encodeURIComponent(documentId)}`,
      undefined,
      ifMatch ? { 'if-match': ifMatch } : {},
    );
  }

  private async call(
    token: string,
    method: string,
    path: string,
    body?: unknown,
    extraHeaders: Record<string, string> = {},
  ): Promise<UpstreamResponse> {
    return readJson(
      await send({ baseUrl: this.baseUrl, timeoutMs: this.timeoutMs }, token, method, path, {
        body,
        extraHeaders,
      }),
    );
  }
}
