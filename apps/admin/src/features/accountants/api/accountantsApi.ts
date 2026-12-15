import { api } from '../../../api/http';
import type { AccountantDecision, AccountantStatus, AdminAccountant } from '../model/accountant';

export async function listAccountants(status: AccountantStatus): Promise<AdminAccountant[]> {
  const body = await api<{ items: AdminAccountant[] }>(`/api/admin/accountants?status=${status}`);
  return body.items;
}

export function decideAccountant(
  userId: string,
  decision: AccountantDecision,
  reason?: string,
): Promise<AdminAccountant> {
  return api<AdminAccountant>(`/api/admin/accountants/${encodeURIComponent(userId)}/${decision}`, {
    method: 'POST',
    body: reason ? { reason } : {},
  });
}
