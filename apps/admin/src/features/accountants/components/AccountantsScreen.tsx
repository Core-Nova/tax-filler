import { useState } from 'react';
import { useMe } from '../../session/hooks/useSession';
import { useAccountantQueue } from '../hooks/useAccountantQueue';
import {
  type AccountantDecision,
  type AccountantStatus,
  type AdminAccountant,
  DECISION_LABELS,
  STATUSES,
  STATUS_LABELS,
  decisionsFor,
  formatDate,
  reasonText,
} from '../model/accountant';
import { DecisionDialog } from './DecisionDialog';

interface Pending {
  profile: AdminAccountant;
  decision: AccountantDecision;
}

function AccountantRow(props: {
  profile: AdminAccountant;
  canDecide: boolean;
  onDecide: (pending: Pending) => void;
}) {
  const { profile, canDecide, onDecide } = props;
  return (
    <tr data-testid="accountant-row">
      <th scope="row">{profile.displayName}</th>
      <td>{profile.email}</td>
      <td>{profile.registrationNumber ?? '–'}</td>
      <td>{formatDate(profile.submittedAt)}</td>
      <td>{reasonText(profile.decisionReason) || '–'}</td>
      <td>
        {canDecide
          ? decisionsFor(profile.status).map((decision) => (
              <button
                key={decision}
                type="button"
                className={`btn ${decision === 'approve' ? 'primary' : 'danger'}`}
                onClick={() => onDecide({ profile, decision })}
              >
                {DECISION_LABELS[decision]}
              </button>
            ))
          : null}
      </td>
    </tr>
  );
}

/**
 * Accountants (N01): requests to work as an accountant, by status. Support sees the list; only an admin approves,
 * rejects or suspends (the BFF and identity-service check again). No tax data is shown, only what the person typed.
 */
export function AccountantsScreen() {
  const me = useMe();
  const canDecide = me.roles.includes('ADMIN');
  const [filter, setFilter] = useState<AccountantStatus>('pending');
  const [pending, setPending] = useState<Pending | undefined>();
  const { state, reload } = useAccountantQueue(filter);

  return (
    <>
      <h1>Accountants</h1>
      <p className="muted">
        Check the name and registration number against the professional register, then approve or
        reject.
      </p>
      <label className="field" style={{ maxWidth: 240 }}>
        <span>Status</span>
        <select value={filter} onChange={(e) => setFilter(e.target.value as AccountantStatus)}>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </label>
      <div role="status" aria-live="polite">
        {state.status === 'loading' ? 'Loading.' : ''}
        {state.status === 'ready' && state.items.length === 0 ? 'No requests in this status.' : ''}
      </div>
      {state.status === 'failed' ? (
        <p className="error" role="alert">
          {state.message}
        </p>
      ) : null}
      {state.status === 'ready' && state.items.length > 0 ? (
        <div className="table-wrap">
          <table>
            <caption className="visually-hidden">Accountant requests</caption>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                <th scope="col">Registration number</th>
                <th scope="col">Sent</th>
                <th scope="col">Last decision</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((profile) => (
                <AccountantRow
                  key={profile.userId}
                  profile={profile}
                  canDecide={canDecide}
                  onDecide={setPending}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {pending ? (
        <DecisionDialog
          profile={pending.profile}
          decision={pending.decision}
          onCancel={() => setPending(undefined)}
          onDone={() => {
            setPending(undefined);
            reload();
          }}
        />
      ) : null}
    </>
  );
}
