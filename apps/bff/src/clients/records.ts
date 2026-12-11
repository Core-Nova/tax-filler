import type { FirmService } from '../models/records.js';
import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** One call to the service that owns a record type. */
export interface RecordCall {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** `/v1/<type>...` with its query string, already encoded. */
  path: string;
  body?: unknown;
  headers: Record<string, string>;
  /** Deadline of the call (composed screens: 2 s); the default of `callJson` otherwise. */
  timeoutMs?: number;
}

/**
 * Calls to the firm services on behalf of the signed-in member: record operations and the reads the composed screens
 * make (insights, identity's firm). An interface so tests can fake it.
 */
export interface RecordUpstream {
  call(service: FirmService, token: string, call: RecordCall): Promise<UpstreamResponse>;
}

/** HTTP to each firm service; a service without a configured address answers 503 `service_unavailable`. */
export class HttpRecordUpstream implements RecordUpstream {
  constructor(private readonly baseUrls: Partial<Record<FirmService, string>>) {}

  async call(service: FirmService, token: string, call: RecordCall): Promise<UpstreamResponse> {
    const baseUrl = this.baseUrls[service];
    if (!baseUrl) return { status: 503, body: { code: 'service_unavailable', status: 503 } };
    return callJson({
      baseUrl,
      token,
      method: call.method,
      path: call.path,
      body: call.body,
      headers: call.headers,
      ...(call.timeoutMs ? { timeoutMs: call.timeoutMs } : {}),
    });
  }
}
