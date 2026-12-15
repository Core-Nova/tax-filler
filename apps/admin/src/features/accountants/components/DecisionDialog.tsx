import { useCallback, useState } from 'react';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { decideAccountant } from '../api/accountantsApi';
import {
  type AccountantDecision,
  type AdminAccountant,
  DECISION_LABELS,
  REASONS,
  accountantProblemText,
  needsReason,
} from '../model/accountant';

interface DecisionDialogProps {
  profile: AdminAccountant;
  decision: AccountantDecision;
  onDone: () => void;
  onCancel: () => void;
}

const EFFECTS: Record<AccountantDecision, string> = {
  approve: 'The account gets the ACCOUNTANT role and can accept client invitations.',
  reject: 'The person can correct the request and send it again.',
  suspend:
    'The ACCOUNTANT role is taken away and the person is signed out. They can no longer act for their clients until approved again.',
};

/** Asks before a decision goes out; reject and suspend need a reason from the closed list. */
export function DecisionDialog({ profile, decision, onDone, onCancel }: DecisionDialogProps) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const withReason = needsReason(decision);

  const confirm = useCallback(() => {
    if (withReason && !reason) {
      setError('Choose a reason.');
      return;
    }
    setBusy(true);
    setError(undefined);
    decideAccountant(profile.userId, decision, withReason ? reason : undefined).then(
      onDone,
      (e: unknown) => {
        setBusy(false);
        setError(accountantProblemText(e));
      },
    );
  }, [decision, onDone, profile.userId, reason, withReason]);

  return (
    <ConfirmDialog
      title={`${DECISION_LABELS[decision]} ${profile.displayName}`}
      confirmLabel={DECISION_LABELS[decision]}
      danger={decision !== 'approve'}
      busy={busy}
      error={error}
      onConfirm={confirm}
      onCancel={onCancel}
    >
      <p>{EFFECTS[decision]}</p>
      {withReason ? (
        <label className="field">
          <span>Reason</span>
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Choose a reason</option>
            {REASONS.map((r) => (
              <option key={r.code} value={r.code}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </ConfirmDialog>
  );
}
