import { useCallback, useState } from 'react';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { requestStatus } from '../api/packsApi';
import {
  type PackStatus,
  type RegisteredPack,
  formatDateTime,
  instantOf,
  nextStatuses,
  packsProblemText,
  statusLabel,
} from '../model/packs';

function StatusDialog(props: {
  pack: RegisteredPack;
  status: PackStatus;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [opensAt, setOpensAt] = useState('');
  const [closesAt, setClosesAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const { pack, status, onDone } = props;
  const confirm = useCallback(() => {
    setBusy(true);
    setError(undefined);
    const dates = { opensAt: instantOf(opensAt), closesAt: instantOf(closesAt) };
    requestStatus(pack.id, status, dates).then(onDone, (e: unknown) => {
      setError(packsProblemText(e));
      setBusy(false);
    });
  }, [pack.id, status, opensAt, closesAt, onDone]);
  return (
    <ConfirmDialog
      title={`Ask to make it ${status}`}
      confirmLabel="Ask for approval"
      danger={status === 'retired'}
      busy={busy}
      error={error}
      onConfirm={confirm}
      onCancel={props.onCancel}
    >
      <p>
        {pack.country} {pack.taxYear} version {pack.packVersion}: {statusLabel(pack.status)} to{' '}
        {statusLabel(status)}. Another admin must approve it before it takes effect.
      </p>
      {status === 'retired' ? (
        <p className="muted">Retired is final: the version is never served again.</p>
      ) : null}
      {status === 'open' ? (
        <div className="row">
          <label>
            Opens (UTC, empty: at once)
            <input
              type="datetime-local"
              value={opensAt}
              onChange={(e) => setOpensAt(e.target.value)}
            />
          </label>
          <label>
            Closes (UTC, empty: no end)
            <input
              type="datetime-local"
              value={closesAt}
              onChange={(e) => setClosesAt(e.target.value)}
            />
          </label>
        </div>
      ) : null}
    </ConfirmDialog>
  );
}

/** Every registered version with its status; the actions ask for a status change. */
export function PackTable(props: {
  packs: RegisteredPack[];
  pendingPackIds: Set<string>;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState<{ pack: RegisteredPack; status: PackStatus }>();
  return (
    <section className="card" aria-label="Rule packs">
      <h2>Rule packs</h2>
      <div className="table-wrap">
        <table>
          <caption className="visually-hidden">Registered rule pack versions</caption>
          <thead>
            <tr>
              <th scope="col">Country</th>
              <th scope="col">Year</th>
              <th scope="col">Version</th>
              <th scope="col">Status</th>
              <th scope="col">Served now</th>
              <th scope="col">Source</th>
              <th scope="col">Open from</th>
              <th scope="col">Open until</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {props.packs.map((pack) => (
              <tr key={pack.id} data-testid="pack-row" data-status={pack.status}>
                <td>{pack.country}</td>
                <td>{pack.taxYear}</td>
                <td>{pack.packVersion}</td>
                <td>{statusLabel(pack.effectiveStatus)}</td>
                <td>{pack.served ? 'Yes' : 'No'}</td>
                <td>{pack.source === 'image' ? 'Built in' : 'Bundle'}</td>
                <td>{formatDateTime(pack.opensAt)}</td>
                <td>{formatDateTime(pack.closesAt)}</td>
                <td>
                  {props.pendingPackIds.has(pack.id) ? (
                    <span className="muted">Change waiting</span>
                  ) : (
                    <div className="row">
                      {nextStatuses(pack.status).map((status) => (
                        <button
                          key={status}
                          type="button"
                          className={`btn ${status === 'retired' ? 'danger' : ''}`}
                          onClick={() => setOpen({ pack, status })}
                        >
                          {status === 'open' && pack.status === 'draft'
                            ? 'Publish'
                            : `Make ${status}`}
                        </button>
                      ))}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open ? (
        <StatusDialog
          pack={open.pack}
          status={open.status}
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
