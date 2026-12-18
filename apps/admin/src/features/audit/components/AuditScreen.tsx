import { type FormEvent, useCallback, useState } from 'react';
import { useStaffActions } from '../hooks/useStaffActions';
import { type AuditFilter, NO_FILTER, filterProblem } from '../model/audit';
import { AuditTable } from './AuditTable';

function FilterForm({ onApply }: { onApply: (filter: AuditFilter) => void }) {
  const [draft, setDraft] = useState<AuditFilter>(NO_FILTER);
  const problem = filterProblem(draft);

  const submit = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      if (!filterProblem(draft)) {
        onApply({ staffId: draft.staffId.trim(), permission: draft.permission.trim() });
      }
    },
    [draft, onApply],
  );

  return (
    <form className="row" onSubmit={submit}>
      <label className="field">
        <span>Staff id</span>
        <input
          type="text"
          value={draft.staffId}
          onChange={(e) => setDraft({ ...draft, staffId: e.target.value })}
        />
      </label>
      <label className="field">
        <span>Permission</span>
        <input
          type="text"
          placeholder="admin.flags.write"
          value={draft.permission}
          onChange={(e) => setDraft({ ...draft, permission: e.target.value })}
        />
      </label>
      <button type="submit" className="btn primary" disabled={problem !== undefined}>
        Apply
      </button>
      {problem ? (
        <span className="error" role="alert">
          {problem}
        </span>
      ) : null}
    </form>
  );
}

/** The Audit page (X18): what staff did on the platform, newest first, from the audit trail. Ids and codes only. */
export function AuditScreen() {
  const [filter, setFilter] = useState<AuditFilter>(NO_FILTER);
  const { state, more } = useStaffActions(filter);
  return (
    <>
      <h1>Audit</h1>
      <p className="muted">
        Actions taken with a staff role, newest first. Staff are shown by id and role, never by name
        or email. Reading this page is itself recorded.
      </p>
      <FilterForm onApply={setFilter} />
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'failed' ? (
        <p className="error" role="alert">
          {state.message}
        </p>
      ) : null}
      {state.status === 'ready' || state.entries.length > 0 ? (
        <div className="card">
          <AuditTable entries={state.entries} />
          {state.next ? (
            <button type="button" className="btn" onClick={more}>
              Show older
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
