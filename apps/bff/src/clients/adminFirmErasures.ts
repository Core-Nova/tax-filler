import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** identity-service's staff reads of firm and client group deletions (V48), with the staff member's own token. */
export interface AdminFirmErasuresClient {
  list(token: string, status: string | undefined): Promise<UpstreamResponse>;
  get(token: string, id: string): Promise<UpstreamResponse>;
}

export class HttpAdminFirmErasuresClient implements AdminFirmErasuresClient {
  constructor(private readonly identityUrl: string) {}

  list(token: string, status: string | undefined) {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.read(token, `/v1/admin/firm-erasures${query}`);
  }

  get(token: string, id: string) {
    return this.read(token, `/v1/admin/firm-erasures/${encodeURIComponent(id)}`);
  }

  private read(token: string, path: string) {
    return callJson({ baseUrl: this.identityUrl, token, method: 'GET', path });
  }
}
