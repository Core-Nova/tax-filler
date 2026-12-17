import { usePackRegistry } from '../hooks/usePackRegistry';
import { changeLabel, formatDateTime } from '../model/packs';
import { PackTable } from './PackTable';
import { PendingChanges } from './PendingChanges';
import { PublishForm } from './PublishForm';

/**
 * Rule packs (CY07): which pack versions the tax engine serves, publication and status changes. Every change waits
 * for a second admin; nothing here changes a pack's files.
 */
export function PacksScreen() {
  const { state, reload } = usePackRegistry();
  return (
    <>
      <h1>Rule packs</h1>
      <p className="muted">
        Open versions are served and new returns may start; closed ones are served for existing
        returns and reprints only. Every publication or status change needs a second admin&apos;s
        approval.
      </p>
      <div role="status" aria-live="polite">
        {state.status === 'loading' ? 'Loading.' : ''}
      </div>
      {state.status === 'failed' ? (
        <p className="error" role="alert">
          {state.message}
        </p>
      ) : null}
      {state.status === 'ready' ? (
        <>
          <PendingChanges changes={state.data.changes} onChanged={reload} />
          <PackTable
            packs={state.data.packs}
            pendingPackIds={
              new Set(state.data.changes.filter((c) => c.state === 'pending').map((c) => c.packId))
            }
            onChanged={reload}
          />
          <PublishForm released={state.data.released} onChanged={reload} />
          <section className="card" aria-label="Recent decisions">
            <h2>Recent decisions</h2>
            <ul>
              {state.data.changes
                .filter((c) => c.state !== 'pending')
                .map((c) => (
                  <li key={c.id} data-testid="decided-change">
                    {changeLabel(c)}: {c.state} by {c.decidedBy} on {formatDateTime(c.decidedAt)}
                  </li>
                ))}
            </ul>
          </section>
        </>
      ) : null}
    </>
  );
}
