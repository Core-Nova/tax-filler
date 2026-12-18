import { useFlagList } from '../../flags/hooks/useFlags';
import { flagsSummary } from '../model/system';

/** A short count of the feature flags in this environment, from what admin-service already serves. */
export function FlagsSummary() {
  const { state } = useFlagList();
  if (state.status === 'loading') return <p className="muted">Loading flags…</p>;
  if (state.status === 'failed') return <p className="muted">The flag summary is not available.</p>;
  const sum = flagsSummary(state.data.flags, new Date());
  return (
    <div className="card" data-testid="flags-summary">
      <h2>Feature flags</h2>
      <p>
        {sum.total} flags: {sum.on} on, {sum.off} off, {sum.overridden} with a rule set here
        {sum.stale > 0 ? `, ${sum.stale} past their removal date` : ''}.
      </p>
    </div>
  );
}
