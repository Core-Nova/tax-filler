import { api } from '../../../api/http';
import type { PlanPurchasePage } from '../model/refund';

const page = (cursor: string | null) => (cursor ? `?cursor=${encodeURIComponent(cursor)}` : '');

/** Every account's refunds still waiting to be paid back by hand, oldest withdrawal first. */
export function waitingRefunds(cursor: string | null): Promise<PlanPurchasePage> {
  return api<PlanPurchasePage>(`/api/admin/plan-refunds${page(cursor)}`);
}

/** One account's paid plans with their refund, newest first. */
export function accountPurchases(
  accountId: string,
  cursor: string | null,
): Promise<PlanPurchasePage> {
  return api<PlanPurchasePage>(
    `/api/admin/accounts/${encodeURIComponent(accountId)}/plan-purchases${page(cursor)}`,
  );
}

/** Records the refund of one purchase paid back by hand, under the payment's reference (204). */
export function recordRefundPaid(
  accountId: string,
  id: string,
  reference: string,
): Promise<undefined> {
  return api<undefined>(
    `/api/admin/accounts/${encodeURIComponent(accountId)}/plan-purchases/${encodeURIComponent(id)}/refund-payment`,
    { method: 'POST', body: { reference } },
  );
}

/**
 * The ids of the accounts with this exact email (the Users search, exact and case-insensitive). The address travels
 * in the query to the BFF only, never in the page URL; nothing but the ids is kept.
 */
export async function accountIdsByEmail(email: string): Promise<string[]> {
  const body = await api<{ users: { id: string }[] }>(
    `/api/admin/users?email=${encodeURIComponent(email)}`,
  );
  return body.users.map((user) => user.id);
}
