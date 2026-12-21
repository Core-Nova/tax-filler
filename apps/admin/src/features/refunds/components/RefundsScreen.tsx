import { useCallback, useState } from 'react';
import type { PlanPurchase } from '../model/refund';
import { AccountLookup } from './AccountLookup';
import { MarkPaidDialog } from './MarkPaidDialog';
import { WaitingRefunds } from './WaitingRefunds';

/**
 * Refunds (V40, ADMIN): paid-plan refunds owed after a withdrawal and paid back by hand. The list of every refund
 * waiting, one account's plans found by exact email, and "Mark as paid" with the payment reference. Ids, amounts,
 * dates and statuses only; never tax data.
 */
export function RefundsScreen() {
  const [paying, setPaying] = useState<PlanPurchase | null>(null);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState('');

  const done = useCallback(() => {
    setNotice(paying ? `Refund of purchase ${paying.id} recorded as paid.` : '');
    setPaying(null);
    setVersion((v) => v + 1);
  }, [paying]);

  return (
    <>
      <h1>Refunds</h1>
      <p className="muted">
        A person who withdraws from a paid plan is owed a refund, paid back by hand within 14 days
        by the means they paid with. Pay it first, then mark it paid here with the payment
        reference.
      </p>
      <div role="status" aria-live="polite">
        {notice}
      </div>
      <WaitingRefunds version={version} onPay={setPaying} />
      <AccountLookup version={version} onPay={setPaying} />
      {paying ? (
        <MarkPaidDialog
          purchase={paying}
          onDone={done}
          onCancel={() => {
            setPaying(null);
          }}
        />
      ) : null}
    </>
  );
}
