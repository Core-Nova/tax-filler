import type { SessionsState } from '../hooks/useUserSessions';

/** Open sessions of an account: when each started and was last seen. No tokens, no IP addresses. */
export function SessionList({ state }: { state: SessionsState }) {
  if (state.status === 'loading') return <p className="muted">Loading sessions.</p>;
  if (state.status === 'failed') return <p className="error">{state.message}</p>;
  if (state.sessions.length === 0) return <p className="muted">No open sessions.</p>;
  return (
    <div className="table-wrap">
      <table aria-label="Open sessions">
        <thead>
          <tr>
            <th>Started</th>
            <th>Last seen</th>
          </tr>
        </thead>
        <tbody>
          {state.sessions.map((session) => (
            <tr key={session.id}>
              <td>{session.createdAt}</td>
              <td>{session.lastSeenAt}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
