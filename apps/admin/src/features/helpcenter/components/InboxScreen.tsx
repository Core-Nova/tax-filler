import { useState } from 'react';
import { useInbox } from '../hooks/useHelpcenter';
import {
  CATEGORY_LABELS,
  type InboxRow,
  STATUS_LABELS,
  type SupportStatus,
  when,
} from '../model/helpcenter';
import { RequestPanel } from './RequestPanel';

function InboxTable(props: {
  rows: InboxRow[];
  selected: string | undefined;
  onOpen: (id: string) => void;
}) {
  if (props.rows.length === 0) return <p className="muted">No requests here.</p>;
  return (
    <div className="table-wrap">
      <table>
        <caption className="visually-hidden">Support requests</caption>
        <thead>
          <tr>
            <th scope="col">Sent</th>
            <th scope="col">Subject</th>
            <th scope="col">Account</th>
            <th scope="col">Answers</th>
            <th scope="col">
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {props.rows.map((row) => (
            <tr key={row.id} data-testid="inbox-row">
              <th scope="row">{when(row.createdAt)}</th>
              <td>{CATEGORY_LABELS[row.category]}</td>
              <td>{row.userId}</td>
              <td>{row.replyCount}</td>
              <td>
                <button
                  type="button"
                  className="btn"
                  aria-pressed={props.selected === row.id}
                  onClick={() => props.onOpen(row.id)}
                >
                  Open
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The Support inbox page (OP08, SUPPORT and ADMIN): requests by status, oldest first; open one to answer or close it. */
export function InboxScreen() {
  const [status, setStatus] = useState<SupportStatus>('open');
  const [open, setOpen] = useState<string | undefined>(undefined);
  const { state, reload } = useInbox(status);

  return (
    <>
      <h1>Support inbox</h1>
      <p className="muted">
        Requests people sent from the app. Answer in plain words; never ask for tax or identity
        numbers here.
      </p>
      <label className="field">
        <span>Show</span>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as SupportStatus);
            setOpen(undefined);
          }}
        >
          {(Object.keys(STATUS_LABELS) as SupportStatus[]).map((key) => (
            <option key={key} value={key}>
              {STATUS_LABELS[key]}
            </option>
          ))}
        </select>
      </label>
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'failed' ? (
        <p className="error" role="alert">
          {state.message}
        </p>
      ) : null}
      {state.status === 'ready' ? (
        <InboxTable rows={state.data} selected={open} onOpen={setOpen} />
      ) : null}
      {open ? <RequestPanel key={open} id={open} onChanged={reload} /> : null}
    </>
  );
}
