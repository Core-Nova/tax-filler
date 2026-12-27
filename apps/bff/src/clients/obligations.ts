import type { ObligationsRequest } from '../schemas/obligations.js';
import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** Which rule pack is asked: the country and the tax year. */
export interface PackAddress {
  country: string;
  year: number;
}

/** tax-engine's obligations of one person (TX03), called with the signed-in user's own token. */
export interface ObligationsClient {
  questions(token: string, pack: PackAddress): Promise<UpstreamResponse>;
  obligations(
    token: string,
    pack: PackAddress,
    body: ObligationsRequest,
  ): Promise<UpstreamResponse>;
}

export class HttpObligationsClient implements ObligationsClient {
  constructor(private readonly engineUrl: string) {}

  questions(token: string, pack: PackAddress) {
    return callJson({
      baseUrl: this.engineUrl,
      token,
      method: 'GET',
      path: `${packPath(pack)}/obligation-questions`,
    });
  }

  obligations(token: string, pack: PackAddress, body: ObligationsRequest) {
    return callJson({
      baseUrl: this.engineUrl,
      token,
      method: 'POST',
      path: `${packPath(pack)}/obligations`,
      body,
      // a pure calculation that stores nothing: safe to repeat, although it is a POST
      retry: true,
    });
  }
}

const packPath = ({ country, year }: PackAddress) =>
  `/v1/${encodeURIComponent(country)}/${String(year)}`;
