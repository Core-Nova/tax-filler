import { useCallback, useState } from 'react';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { useMe } from '../../session/hooks/useSession';
import { decideChange } from '../api/packsApi';
import { type PackChange, changeLabel, formatDateTime, packsProblemText } from '../model/packs';

type Decision = 'approve' | 'reject';

function DecideDialog(props: {
  change: PackChange;
  decision: Decision;
  own: boolean;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const { change, decision, onDone } = props;
  const confirm = useCallback(() => {
    setBusy(true);
    setError(undefined);
    decideChange(change.id, decision).then(onDone, (e: unknown) => {
      setError(packsProblemText(e));
      setBusy(false);
    });
  }, [change.id, decision, onDone]);
  const rejectTitle = props.own ? 'Withdraw your request' : 'Reject the change';
  return (
    <ConfirmDialog
      title={decision === 'approve' ? 'Approve the change' : rejectTitle}
      confirmLabel={decision === 'approve' ? 'Approve' : props.own ? 'Withdraw' : 'Reject'}
      danger={decision === 'reject'}
      busy={busy}
      error={error}
      onConfirm={confirm}
      onCancel={props.onCancel}
    >
      <p>{changeLabel(change)}.</p>
      <p className="muted">
        {decision === 'approve'
          ? 'It takes effect at once: the engine serves the pack by its new status.'
          : 'Nothing changes; the request is closed.'}
      </p>
    </ConfirmDialog>
  );
}

/** Pending changes. Another admin approves; the requester sees "another admin decides" and may withdraw. */
export function PendingChanges(props: { changes: PackChange[]; onChanged: () => void }) {
  const me = useMe();
  const [open, setOpen] = useState<{ change: PackChange; decision: Decision }>();
  const pending = props.changes.filter((c) => c.state === 'pending');
  return (
    <section className="card" aria-label="Waiting for approval">
      <h2>Waiting for approval</h2>
      {pending.length === 0 ? <p className="muted">No changes waiting.</p> : null}
      {pending.length > 0 ? (
        <div className="table-wrap">
          <table>
            <caption className="visually-hidden">Pack changes waiting for a second admin</caption>
            <thead>
              <tr>
                <th scope="col">Change</th>
                <th scope="col">Asked by</th>
                <th scope="col">Asked</th>
                <th scope="col">Opens</th>
                <th scope="col">Closes</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pending.map((change) => {
                const own = change.requestedBy === me.user.id;
                return (
                  <tr key={change.id} data-testid="pending-change">
                    <td>{changeLabel(change)}</td>
                    <td>{change.requestedBy}</td>
                    <td>{formatDateTime(change.requestedAt)}</td>
                    <td>{formatDateTime(change.opensAt)}</td>
                    <td>{formatDateTime(change.closesAt)}</td>
                    <td>
                      <div className="row">
                        {own ? (
                          <span className="muted">Your own request: another admin decides</span>
                        ) : (
                          <button
                            type="button"
                            className="btn primary"
                            onClick={() => setOpen({ change, decision: 'approve' })}
                          >
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn danger"
                          onClick={() => setOpen({ change, decision: 'reject' })}
                        >
                          {own ? 'Withdraw' : 'Reject'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {open ? (
        <DecideDialog
          change={open.change}
          decision={open.decision}
          own={open.change.requestedBy === me.user.id}
          onCancel={() => setOpen(undefined)}
          onDone={() => {
            setOpen(undefined);
            props.onChanged();
          }}
        />
      ) : null}
    </section>
  );
}
