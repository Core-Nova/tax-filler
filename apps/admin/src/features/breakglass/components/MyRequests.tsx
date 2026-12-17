import type { ListState } from '../hooks/useBreakGlass';
import { useNow } from '../hooks/useBreakGlass';
import {
  type BreakGlassSession,
  STATUS_LABELS,
  canOpen,
  displayStatus,
  formatDateTime,
  reasonLabel,
} from '../model/breakGlass';

/** The support member's own requests with their status; an approved one can be opened. */
export function MyRequests(props: {
  state: ListState<BreakGlassSession>;
  onOpen: (id: string) => void;
  busy: boolean;
}) {
  const now = useNow();
  const { state } = props;
  return (
    <section className="card" aria-label="My requests">
      <h2>My requests</h2>
      <div role="status" aria-live="polite">
        {state.status === 'loading' ? 'Loading.' : ''}
        {state.status === 'ready' && state.items.length === 0 ? 'No requests yet.' : ''}
      </div>
      {state.status === 'failed' ? (
        <p className="error" role="alert">
          {state.message}
        </p>
      ) : null}
      {state.status === 'ready' && state.items.length > 0 ? (
        <div className="table-wrap">
          <table>
            <caption className="visually-hidden">My emergency access requests</caption>
            <thead>
              <tr>
                <th scope="col">Account</th>
                <th scope="col">Ticket</th>
                <th scope="col">Reason</th>
                <th scope="col">Asked</th>
                <th scope="col">Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((item) => (
                <tr key={item.id} data-testid="my-request">
                  <td>{item.userId}</td>
                  <td>{item.ticket}</td>
                  <td>{reasonLabel(item.reason)}</td>
                  <td>{formatDateTime(item.createdAt)}</td>
                  <td>{STATUS_LABELS[displayStatus(item, now)]}</td>
                  <td>
                    {canOpen(item, now) ? (
                      <button
                        type="button"
                        className="btn primary"
                        disabled={props.busy}
                        onClick={() => props.onOpen(item.id)}
                      >
                        Open
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
