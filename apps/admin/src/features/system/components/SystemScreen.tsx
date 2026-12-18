import { useSystemVersions } from '../hooks/useSystemVersions';
import { type SystemVersions, driftCount } from '../model/system';
import { FlagsSummary } from './FlagsSummary';
import { VersionTable } from './VersionTable';

function DriftNote({ versions }: { versions: SystemVersions }) {
  if (!versions.drift) {
    return <p className="muted">Every reachable service runs the same build.</p>;
  }
  const n = driftCount(versions);
  return (
    <p className="error" role="status">
      {n === 1 ? '1 service runs' : `${n} services run`} a different build than the rest.
    </p>
  );
}

/** The System page: which build each service of this environment runs, and whether they drift apart. */
export function SystemScreen() {
  const { state, reload } = useSystemVersions();
  return (
    <>
      <h1>System</h1>
      <p className="muted">Version and commit of each running service. Nothing here shows data.</p>
      <p>
        <button
          type="button"
          className="btn"
          onClick={reload}
          disabled={state.status === 'loading'}
        >
          Refresh
        </button>
      </p>
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'failed' ? (
        <p className="error" role="alert">
          {state.message}
        </p>
      ) : null}
      {state.status === 'ready' ? (
        <div className="card">
          <h2>
            Environment: <span data-testid="environment">{state.data.environment}</span>
          </h2>
          <DriftNote versions={state.data} />
          <VersionTable services={state.data.services} />
        </div>
      ) : null}
      <FlagsSummary />
    </>
  );
}
