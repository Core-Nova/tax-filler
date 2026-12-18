import { api } from '../../../api/http';
import type { AuditFilter, AuditPage } from '../model/audit';

const PAGE_SIZE = 25;

export function staffActions(filter: AuditFilter, cursor: string | null): Promise<AuditPage> {
  const search = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (filter.staffId) search.set('staffId', filter.staffId);
  if (filter.permission) search.set('permission', filter.permission);
  if (cursor) search.set('cursor', cursor);
  return api<AuditPage>(`/api/admin/audit?${search.toString()}`);
}
