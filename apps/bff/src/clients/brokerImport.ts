import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** Parsing and storing up to 5000 trades in one call: more time than the default deadline. */
const IMPORT_TIMEOUT_MS = 30_000;

/**
 * The broker CSV import (K19, flag `documents.broker_csv`): document-service makes one `broker_statement` document
 * per row, filing-service confirms their proposals in one call. Called with the caller's token (the acting one while acting).
 */
export interface BrokerImportClient {
  /** document-service `POST /v1/imports/broker-csv`: the bytes as they came, never read here. */
  importCsv(token: string, caseId: string, taxYear: number, csv: Buffer): Promise<UpstreamResponse>;
  /** document-service `GET /v1/imports/broker-csv/template`: the header-only file (no token). */
  template(): Promise<UpstreamResponse>;
  /** filing-service `POST /v1/cases/{id}/proposals/confirm-many`. */
  confirmMany(
    token: string,
    caseId: string,
    documentIds: string[],
    ifMatch: string | undefined,
  ): Promise<UpstreamResponse>;
}

export class HttpBrokerImportClient implements BrokerImportClient {
  constructor(
    private documentUrl: string,
    private filingUrl: string,
    private timeoutMs = 4000,
  ) {}

  importCsv(token: string, caseId: string, taxYear: number, csv: Buffer) {
    const query = new URLSearchParams({ caseId, taxYear: String(taxYear) });
    return callJson({
      baseUrl: this.documentUrl,
      token,
      method: 'POST',
      path: `/v1/imports/broker-csv?${query.toString()}`,
      raw: csv,
      headers: { 'content-type': 'text/csv' },
      timeoutMs: IMPORT_TIMEOUT_MS,
    });
  }

  template() {
    return callJson({
      baseUrl: this.documentUrl,
      token: '',
      method: 'GET',
      path: '/v1/imports/broker-csv/template',
      headers: { accept: 'text/csv' },
      timeoutMs: this.timeoutMs,
    });
  }

  confirmMany(token: string, caseId: string, documentIds: string[], ifMatch: string | undefined) {
    return callJson({
      baseUrl: this.filingUrl,
      token,
      method: 'POST',
      path: `/v1/cases/${encodeURIComponent(caseId)}/proposals/confirm-many`,
      body: { documentIds },
      headers: ifMatch ? { 'if-match': ifMatch } : {},
      timeoutMs: IMPORT_TIMEOUT_MS,
    });
  }
}
