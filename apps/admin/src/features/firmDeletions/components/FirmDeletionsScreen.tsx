import { useState } from 'react';
import { useDeletions } from '../hooks/useDeletions';
import { type DeletionStatus, STATUSES, STATUS_WORDS } from '../model/deletion';
import { DeletionCard } from './DeletionCard';

/**
 * Deletions of firms and client groups (V48), read only: staff see where each stands and can start or cancel nothing.
 */
export function FirmDeletionsScreen() {
  const [status, setStatus] = useState<DeletionStatus>('started');
  const state = useDeletions(status);
  return (
    <>
      <h1>Firm deletions</h1>
      <p className="muted">
        Firms and client groups whose data a partner asked to delete. Read only: only a partner of
        the firm asks, confirms or cancels. Ids, codes and counts only. At most 200, oldest first.
      </p>
      <label className="field">
        <span>Status</span>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as DeletionStatus);
          }}
        >
          {STATUSES.map((value) => (
            <option key={value} value={value}>
              {STATUS_WORDS[value]}
            </option>
          ))}
        </select>
      </label>
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'failed' ? (
        <p className="error" role="alert">
          {state.message}
        </p>
      ) : null}
      {state.status === 'ready' && state.items.length === 0 ? (
        <p className="muted">No deletions with this status.</p>
      ) : null}
      {state.status === 'ready'
        ? state.items.map((deletion) => <DeletionCard key={deletion.id} deletion={deletion} />)
        : null}
    </>
  );
}
