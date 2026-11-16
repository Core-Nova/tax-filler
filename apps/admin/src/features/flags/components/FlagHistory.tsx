import { useFlagHistory } from '../hooks/useFlags';
import { ruleSummary } from '../model/flag';

/** Who changed the flag, when, and from what to what; newest first. */
export function FlagHistory({ flagKey, version }: { flagKey: string; version: number }) {
  const history = useFlagHistory(flagKey, version);
  return (
    <section aria-label="History">
      <h2>History</h2>
      {history.status === 'loading' ? <p className="muted">Loading history.</p> : null}
      {history.status === 'failed' ? <p className="error">{history.message}</p> : null}
      {history.status === 'ready' && history.data.length === 0 ? (
        <p className="muted">No changes yet.</p>
      ) : null}
      {history.status === 'ready' ? (
        <ul style={{ paddingLeft: 18 }}>
          {history.data.map((change) => (
            <li key={change.id}>
              <strong>{change.changedBy}</strong> on{' '}
              {change.changedAt.slice(0, 16).replace('T', ' ')}: {ruleSummary(change.oldRule)} →{' '}
              {ruleSummary(change.newRule)}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
