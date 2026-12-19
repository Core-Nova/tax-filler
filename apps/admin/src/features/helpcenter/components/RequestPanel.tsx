import { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { closeRequest, getRequest, replyToRequest } from '../api/helpcenterApi';
import {
  CATEGORY_LABELS,
  type InboxRequest,
  STATUS_LABELS,
  helpProblemText,
  when,
} from '../model/helpcenter';

/** Splits plain text into paragraphs at blank lines. */
function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n\s*\n/).map((part, i) => (
        <p key={i} style={{ whiteSpace: 'pre-wrap' }}>
          {part}
        </p>
      ))}
    </>
  );
}

function Thread({ request }: { request: InboxRequest }) {
  return (
    <>
      <p className="muted">
        {CATEGORY_LABELS[request.category]} · account {request.userId} · sent{' '}
        {when(request.createdAt)} · <strong>{STATUS_LABELS[request.status]}</strong>
      </p>
      <div className="card" data-testid="request-message">
        <Paragraphs text={request.message} />
      </div>
      {request.replies.map((reply) => (
        <div className="card" key={reply.id} data-testid="request-reply">
          <p className="muted">
            Answer by staff {reply.authorId}, {when(reply.createdAt)}
          </p>
          <Paragraphs text={reply.message} />
        </div>
      ))}
    </>
  );
}

/**
 * One support request (OP08): the person's message, the answers so far, a reply box and "Close". The text is shown to
 * staff only and is never copied into the address or the page title.
 */
export function RequestPanel({ id, onChanged }: { id: string; onChanged: () => void }) {
  const [request, setRequest] = useState<InboxRequest | undefined>(undefined);
  const [answer, setAnswer] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    let current = true;
    getRequest(id).then(
      (loaded) => current && setRequest(loaded),
      (e: unknown) => current && setError(helpProblemText(e)),
    );
    return () => {
      current = false;
    };
  }, [id]);

  const act = useCallback(
    async (work: () => Promise<InboxRequest>) => {
      setBusy(true);
      setError(undefined);
      try {
        setRequest(await work());
        setAnswer('');
        setAsking(false);
        onChanged();
      } catch (e) {
        setError(helpProblemText(e));
      } finally {
        setBusy(false);
      }
    },
    [onChanged],
  );

  const send = useCallback(() => act(() => replyToRequest(id, answer.trim())), [act, id, answer]);
  const close = useCallback(() => act(() => closeRequest(id)), [act, id]);

  return (
    <section className="card" aria-label="Support request">
      <h2>Support request</h2>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {request ? <Thread request={request} /> : null}
      {request && request.status !== 'closed' ? (
        <>
          <label className="field">
            <span>Your answer</span>
            <textarea
              rows={6}
              maxLength={4000}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
            />
          </label>
          <div className="row">
            <button
              type="button"
              className="btn primary"
              onClick={send}
              disabled={busy || !answer.trim()}
            >
              Send answer
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() => setAsking(true)}
              disabled={busy}
            >
              Close request
            </button>
          </div>
        </>
      ) : null}
      {asking ? (
        <ConfirmDialog
          title="Close the request"
          confirmLabel="Close request"
          danger
          busy={busy}
          error={error}
          onConfirm={close}
          onCancel={() => setAsking(false)}
        >
          <p>The person sees the request as closed and cannot get more answers on it.</p>
        </ConfirmDialog>
      ) : null}
    </section>
  );
}
