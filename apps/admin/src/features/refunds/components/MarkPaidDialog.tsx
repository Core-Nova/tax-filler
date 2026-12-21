import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { useMarkPaid } from '../hooks/useMarkPaid';
import { type PlanPurchase, formatMoney } from '../model/refund';

interface MarkPaidDialogProps {
  purchase: PlanPurchase;
  onDone: () => void;
  onCancel: () => void;
}

/** Asks before recording a refund paid back by hand; the payment reference is required and checked as billing checks it. */
export function MarkPaidDialog({ purchase, onDone, onCancel }: Readonly<MarkPaidDialogProps>) {
  const pay = useMarkPaid(purchase, onDone);
  return (
    <ConfirmDialog
      title="Mark refund as paid"
      confirmLabel="Mark as paid"
      busy={pay.busy}
      error={pay.error}
      onConfirm={pay.confirm}
      onCancel={onCancel}
    >
      <p>
        Record that the refund of <strong>{formatMoney(purchase.refund)}</strong> for purchase{' '}
        <code>{purchase.id}</code> of account <code>{purchase.accountId}</code> was paid back. Do
        this only after the money has left; it cannot be undone here.
      </p>
      <label className="field">
        <span>Payment reference</span>
        <input
          type="text"
          value={pay.reference}
          autoComplete="off"
          aria-invalid={pay.problem !== undefined}
          aria-describedby="reference-help"
          onChange={(e) => {
            pay.setReference(e.target.value);
          }}
        />
      </label>
      <p id="reference-help" className={pay.problem ? 'error' : 'muted'}>
        {pay.problem ??
          'The reference of the bank transfer or the provider (letters, digits, dot, dash, underscore; at most 64).'}
      </p>
    </ConfirmDialog>
  );
}
