import { type FormEvent, useCallback, useState } from 'react';
import { requestAccess } from '../api/breakGlassApi';
import {
  type BreakGlassReason,
  REASONS,
  breakGlassProblemText,
  validTicket,
  validUserId,
} from '../model/breakGlass';

/** What is wrong with the form, in words, or undefined when it may be sent. */
function checkRequest(userId: string, reason: string, ticket: string): string | undefined {
  if (!validUserId(userId)) return 'Enter the account id (from the Users page).';
  if (!reason) return 'Choose a reason.';
  if (!validTicket(ticket)) return 'Enter the ticket reference only: letters, digits and . _ # -';
  return undefined;
}

/** Support's request: the account id (from the Users page), a reason from the list and the ticket reference. */
export function RequestForm({ onFiled }: { onFiled: () => void }) {
  const [userId, setUserId] = useState('');
  const [reason, setReason] = useState<BreakGlassReason | ''>('');
  const [ticket, setTicket] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | undefined>();

  const submit = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      const id = userId.trim();
      const ref = ticket.trim();
      const problem = checkRequest(id, reason, ref);
      if (problem || !reason)
        return setMessage({ text: problem ?? 'Choose a reason.', error: true });
      setBusy(true);
      requestAccess({ userId: id, reason, ticket: ref })
        .then(() => {
          setUserId('');
          setReason('');
          setTicket('');
          setMessage({ text: 'Request sent. Another staff member must approve it.', error: false });
          onFiled();
        })
        .catch((error: unknown) => setMessage({ text: breakGlassProblemText(error), error: true }))
        .finally(() => setBusy(false));
    },
    [userId, reason, ticket, onFiled],
  );

  return (
    <form className="card" onSubmit={submit} aria-label="Ask for emergency access" noValidate>
      <h2>Ask for emergency access</h2>
      <p className="muted">
        Read one user&apos;s case for a support ticket, read only, for 30 minutes after an admin
        approves. Do not type names or tax details here.
      </p>
      <label className="field">
        <span>Account id</span>
        <input
          type="text"
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          autoComplete="off"
        />
      </label>
      <label className="field">
        <span>Reason</span>
        <select value={reason} onChange={(e) => setReason(e.target.value as BreakGlassReason)}>
          <option value="">Choose…</option>
          {REASONS.map((r) => (
            <option key={r.code} value={r.code}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Ticket reference</span>
        <input
          type="text"
          value={ticket}
          maxLength={64}
          onChange={(e) => setTicket(e.target.value)}
          autoComplete="off"
        />
      </label>
      {message ? (
        <p className={message.error ? 'error' : 'muted'} role={message.error ? 'alert' : 'status'}>
          {message.text}
        </p>
      ) : null}
      <button type="submit" className="btn primary" disabled={busy}>
        Send request
      </button>
    </form>
  );
}
