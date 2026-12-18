import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

export interface StaffActionQuery {
  staffId?: string | undefined;
  permission?: string | undefined;
  cursor?: string | undefined;
  limit?: number | undefined;
}

/** audit-service's list of staff actions (X18), called with the signed-in admin's own token. */
export interface AdminAuditClient {
  staffActions(token: string, query: StaffActionQuery): Promise<UpstreamResponse>;
}

export class HttpAdminAuditClient implements AdminAuditClient {
  constructor(private readonly auditUrl: string) {}

  staffActions(token: string, query: StaffActionQuery) {
    const search = new URLSearchParams();
    if (query.staffId) search.set('staffId', query.staffId);
    if (query.permission) search.set('permission', query.permission);
    if (query.cursor) search.set('cursor', query.cursor);
    if (query.limit !== undefined) search.set('limit', String(query.limit));
    const suffix = search.size > 0 ? `?${search.toString()}` : '';
    return callJson({
      baseUrl: this.auditUrl,
      token,
      method: 'GET',
      path: `/v1/audit/admin${suffix}`,
    });
  }
}
