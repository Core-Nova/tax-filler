import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** document-service's registry of document types (TX05), called with the signed-in user's own token. */
export interface DocumentTypesClient {
  registry(token: string): Promise<UpstreamResponse>;
}

export class HttpDocumentTypesClient implements DocumentTypesClient {
  constructor(private readonly documentUrl: string) {}

  registry(token: string) {
    return callJson({
      baseUrl: this.documentUrl,
      token,
      method: 'GET',
      path: '/v1/document-types',
    });
  }
}
