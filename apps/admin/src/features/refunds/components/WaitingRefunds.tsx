import { waitingRefunds } from '../api/refundsApi';
import { usePurchasePages } from '../hooks/usePurchasePages';
import type { PlanPurchase } from '../model/refund';
import { PurchaseTable } from './PurchaseTable';

interface WaitingRefundsProps {
  version: number;
  onPay: (purchase: PlanPurchase) => void;
}

/** Every account's refunds still waiting to be paid back by hand, oldest withdrawal first. */
export function WaitingRefunds({ version, onPay }: Readonly<WaitingRefundsProps>) {
  const { state, more } = usePurchasePages(waitingRefunds, version);
  return (
    <section className="card" aria-labelledby="waiting-title">
      <h2 id="waiting-title">Waiting to be paid back</h2>
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'failed' ? (
        <p className="error" role="alert">
          {state.message}
        </p>
      ) : null}
      {state.status === 'ready' || state.items.length > 0 ? (
        <PurchaseTable
          purchases={state.items}
          caption="Refunds waiting, oldest withdrawal first"
          empty="No refund is waiting to be paid back."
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
