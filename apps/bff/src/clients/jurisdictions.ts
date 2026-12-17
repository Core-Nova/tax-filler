import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** tax-engine's pack registry as a user sees it (CY07), called with the signed-in user's own token. */
export interface JurisdictionsClient {
  list(token: string): Promise<UpstreamResponse>;
}

export class HttpJurisdictionsClient implements JurisdictionsClient {
  constructor(private readonly engineUrl: string) {}

  list(token: string) {
    return callJson({
      baseUrl: this.engineUrl,
      token,
      method: 'GET',
      path: '/v1/jurisdictions',
    });
  }
}
