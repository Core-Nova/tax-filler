import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** tax-engine's country wording of a pack (CY18), called with the signed-in user's own token. */
export interface PackUiClient {
  get(token: string, country: string, year: number): Promise<UpstreamResponse>;
}

export class HttpPackUiClient implements PackUiClient {
  constructor(private readonly engineUrl: string) {}

  get(token: string, country: string, year: number) {
    return callJson({
      baseUrl: this.engineUrl,
      token,
      method: 'GET',
      path: `/v1/${encodeURIComponent(country)}/${year}/ui`,
    });
  }
}
