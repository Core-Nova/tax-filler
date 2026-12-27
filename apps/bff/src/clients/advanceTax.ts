import type { AdvanceTaxRequest } from '../schemas/advanceTax.js';
import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';
import type { PackAddress } from './obligations.js';

/** tax-engine's quarterly advance tax of a person (TX23), called with the signed-in user's own token. */
export interface AdvanceTaxClient {
  layout(token: string, pack: PackAddress): Promise<UpstreamResponse>;
  compute(token: string, pack: PackAddress, body: AdvanceTaxRequest): Promise<UpstreamResponse>;
}

export class HttpAdvanceTaxClient implements AdvanceTaxClient {
  constructor(private readonly engineUrl: string) {}

  layout(token: string, pack: PackAddress) {
    return callJson({
      baseUrl: this.engineUrl,
      token,
      method: 'GET',
      path: `${basePath(pack)}/layout`,
    });
  }

  compute(token: string, pack: PackAddress, body: AdvanceTaxRequest) {
    return callJson({
      baseUrl: this.engineUrl,
      token,
      method: 'POST',
      path: `${basePath(pack)}/compute`,
      body,
      // a pure calculation that stores nothing: safe to repeat, although it is a POST
      retry: true,
    });
  }
}

const basePath = ({ country, year }: PackAddress) =>
  `/v1/${encodeURIComponent(country)}/${String(year)}/advance-tax`;
