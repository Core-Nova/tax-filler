import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

export type PackDecision = 'approve' | 'reject';

export interface PublishReleased {
  country: string;
  taxYear: number;
  packVersion: string;
  opensAt?: string | null | undefined;
  closesAt?: string | null | undefined;
}

export interface PublishUpload {
  bundle: string;
  opensAt?: string | null | undefined;
  closesAt?: string | null | undefined;
}

export interface PackStatusChange {
  status: string;
  opensAt?: string | null | undefined;
  closesAt?: string | null | undefined;
}

/** tax-engine's pack registry for admins (CY07), called with the signed-in admin's own token. */
export interface AdminPacksClient {
  registry(token: string): Promise<UpstreamResponse>;
  publishReleased(token: string, body: PublishReleased): Promise<UpstreamResponse>;
  publishUpload(token: string, body: PublishUpload): Promise<UpstreamResponse>;
  requestStatus(token: string, packId: string, body: PackStatusChange): Promise<UpstreamResponse>;
  decide(token: string, changeId: string, decision: PackDecision): Promise<UpstreamResponse>;
}

const id = (value: string) => encodeURIComponent(value);

/** An upload carries up to 768 KiB of zip: give the engine longer than the usual 4 s. */
const UPLOAD_TIMEOUT_MS = 15_000;

export class HttpAdminPacksClient implements AdminPacksClient {
  constructor(private readonly engineUrl: string) {}

  registry(token: string) {
    return this.call(token, 'GET', '/v1/admin/packs');
  }
  publishReleased(token: string, body: PublishReleased) {
    return this.call(token, 'POST', '/v1/admin/packs/releases', body);
  }
  publishUpload(token: string, body: PublishUpload) {
    return this.call(token, 'POST', '/v1/admin/packs/uploads', body, UPLOAD_TIMEOUT_MS);
  }
  requestStatus(token: string, packId: string, body: PackStatusChange) {
    return this.call(token, 'POST', `/v1/admin/packs/${id(packId)}/status`, body);
  }
  decide(token: string, changeId: string, decision: PackDecision) {
    return this.call(token, 'POST', `/v1/admin/packs/changes/${id(changeId)}/${decision}`);
  }

  private call(token: string, method: string, path: string, body?: unknown, timeoutMs?: number) {
    return callJson({
      baseUrl: this.engineUrl,
      token,
      method,
      path,
      ...(body !== undefined ? { body } : {}),
      ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    });
  }
}
