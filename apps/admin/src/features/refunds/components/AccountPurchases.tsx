import { useCallback } from 'react';
import { accountPurchases } from '../api/refundsApi';
import { usePurchasePages } from '../hooks/usePurchasePages';
import type { PlanPurchase } from '../model/refund';
import { PurchaseTable } from './PurchaseTable';

interface AccountPurchasesProps {
  accountId: string;
  version: number;
  onPay: (purchase: PlanPurchase) => void;
}

/** One account's paid plans with their refund, newest first. */
export function AccountPurchases({ accountId, version, onPay }: Readonly<AccountPurchasesProps>) {
  const load = useCallback(
    (cursor: string | null) => accountPurchases(accountId, cursor),
    [accountId],
  );
  const { state, more } = usePurchasePages(load, version);
  return (
    <section aria-label={`Paid plans of account ${accountId}`}>
      <h3>
        Account <code>{accountId}</code>
      </h3>
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'failed' ? (
        <p className="error" role="alert">
          {state.message}
        </p>
      ) : null}
      {state.status === 'ready' || state.items.length > 0 ? (
        <PurchaseTable
          purchases={state.items}
          caption={`Paid plans of account ${accountId}, newest first`}
          empty="This account has bought no paid plan."
          onPay={onPay}
        />
      ) : null}
      {state.next ? (
        <button type="button" className="btn" onClick={more}>
          Show more
        </button>
      ) : null}
    </section>
  );
}
