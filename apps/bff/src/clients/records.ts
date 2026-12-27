import type { FirmService, RecordCall } from '../models/records.js';
export type { RecordCall };
import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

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
      ...(call.raw ? { raw: call.raw } : {}),
      headers: call.headers,
      ...(call.timeoutMs ? { timeoutMs: call.timeoutMs } : {}),
      ...(call.connectTimeoutMs ? { connectTimeoutMs: call.connectTimeoutMs } : {}),
    });
  }
}
