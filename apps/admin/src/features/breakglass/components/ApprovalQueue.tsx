import { decideRequest, pendingRequests } from '../api/breakGlassApi';
import { useCallback, useState } from 'react';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { useMe } from '../../session/hooks/useSession';
import { useList } from '../hooks/useBreakGlass';
import {
  type BreakGlassSession,
  breakGlassProblemText,
  formatDateTime,
  reasonLabel,
} from '../model/breakGlass';

type Decision = 'approve' | 'reject';

function DecideDialog(props: {
  item: BreakGlassSession;
  decision: Decision;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const { item, decision, onDone } = props;
  const confirm = useCallback(() => {
    setBusy(true);
    setError(undefined);
    decideRequest(item.id, decision).then(onDone, (e: unknown) => {
      setError(breakGlassProblemText(e));
      setBusy(false);
    });
  }, [item.id, decision, onDone]);
  return (
    <ConfirmDialog
      title={decision === 'approve' ? 'Approve emergency access' : 'Reject emergency access'}
      confirmLabel={decision === 'approve' ? 'Approve' : 'Reject'}
      danger={decision === 'reject'}
      busy={busy}
      error={error}
      onConfirm={confirm}
      onCancel={props.onCancel}
    >
      <p>
        {decision === 'approve'
          ? `Staff member ${item.requestedBy} may then read account ${item.userId} for 30 minutes, read only.`
          : `The request of staff member ${item.requestedBy} for account ${item.userId} is refused.`}
      </p>
      <p className="muted">
        Ticket {item.ticket}: {reasonLabel(item.reason)}. Check the ticket before you approve.
      </p>
    </ConfirmDialog>
  );
}

/** The admins' approval queue: someone else's requests only; one's own shows no buttons (identity refuses too). */
export function ApprovalQueue() {
  const me = useMe();
  const { state, reload } = useList(pendingRequests);
  const [pending, setPending] = useState<{ item: BreakGlassSession; decision: Decision }>();
  return (
    <section className="card" aria-label="Approval queue">
      <h2>Waiting for approval</h2>
      <div role="status" aria-live="polite">
        {state.status === 'loading' ? 'Loading.' : ''}
        {state.status === 'ready' && state.items.length === 0 ? 'No requests waiting.' : ''}
      </div>
      {state.status === 'failed' ? (
        <p className="error" role="alert">
          {state.message}
        </p>
      ) : null}
      {state.status === 'ready' && state.items.length > 0 ? (
        <div className="table-wrap">
          <table>
            <caption className="visually-hidden">
              Emergency access requests waiting for approval
            </caption>
            <thead>
              <tr>
                <th scope="col">Asked by</th>
                <th scope="col">Account</th>
                <th scope="col">Ticket</th>
                <th scope="col">Reason</th>
                <th scope="col">Asked</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((item) => (
                <tr key={item.id} data-testid="pending-request">
                  <td>{item.requestedBy}</td>
                  <td>{item.userId}</td>
                  <td>{item.ticket}</td>
                  <td>{reasonLabel(item.reason)}</td>
                  <td>{formatDateTime(item.createdAt)}</td>
                  <td>
                    {item.requestedBy === me.user.id ? (
                      <span className="muted">Your own request: another admin decides</span>
                    ) : (
                      <div className="row">
                        <button
                          type="button"
                          className="btn primary"
                          onClick={() => setPending({ item, decision: 'approve' })}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="btn danger"
                          onClick={() => setPending({ item, decision: 'reject' })}
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {pending ? (
        <DecideDialog
          item={pending.item}
          decision={pending.decision}
          onCancel={() => setPending(undefined)}
          onDone={() => {
            setPending(undefined);
            reload();
          }}
        />
      ) : null}
    </section>
  );
}
