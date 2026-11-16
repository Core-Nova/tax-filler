import type { Remote } from '../hooks/useRemote';

/** Loading and error text for a remote result; empty for idle and ready. */
export function StateNote({ state }: { state: Remote<unknown> }) {
  if (state.status === 'loading') return <p className="muted">Loading…</p>;
  if (state.status === 'failed') {
    return (
      <p className="error" role="alert">
        {state.message}
      </p>
    );
  }
  return null;
}

export function EmptyNote() {
  return <p className="muted">No activity in this period.</p>;
}
