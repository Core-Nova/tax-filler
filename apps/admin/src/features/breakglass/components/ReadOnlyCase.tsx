import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { caseAnswers, caseDocuments, userCases } from '../api/breakGlassApi';
import {
  type BreakGlassAnswers,
  type BreakGlassOpen,
  type CaseDocumentEntry,
  type CaseSummary,
  breakGlassProblemText,
  formatDateTime,
  sessionOver,
  validUserId,
} from '../model/breakGlass';

interface CaseView {
  answers: BreakGlassAnswers;
  documents: CaseDocumentEntry[];
}

async function loadCase(id: string, caseId: string): Promise<CaseView> {
  const [answers, documents] = await Promise.all([
    caseAnswers(id, caseId),
    caseDocuments(id, caseId),
  ]);
  return { answers, documents };
}

function valueText(value: unknown): string {
  if (value === null || value === undefined) return '–';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function CaseDetails({ view }: { view: CaseView }) {
  const theCase = (view.answers.case ?? {}) as Partial<CaseSummary>;
  const answers = Object.entries(view.answers.answers ?? {});
  return (
    <div data-testid="case-view">
      <h3>
        Case {theCase.taxYear ?? ''} · {theCase.status ?? ''} · {theCase.currency ?? ''}
      </h3>
      <h4>Answers</h4>
      {answers.length === 0 ? <p className="muted">No answers stored.</p> : null}
      <dl className="answers">
        {answers.map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{valueText(value)}</dd>
          </div>
        ))}
      </dl>
      <h4>Documents</h4>
      {view.documents.length === 0 ? <p className="muted">No documents.</p> : null}
      {view.documents.length > 0 ? (
        <div className="table-wrap">
          <table>
            <caption className="visually-hidden">Documents of the case</caption>
            <thead>
              <tr>
                <th scope="col">Type</th>
                <th scope="col">Source</th>
                <th scope="col">State</th>
                <th scope="col">Changed</th>
              </tr>
            </thead>
            <tbody>
              {view.documents.map((doc) => (
                <tr key={doc.documentId}>
                  <td>{doc.docType ?? '–'}</td>
                  <td>{doc.source ?? '–'}</td>
                  <td>{doc.status ?? '–'}</td>
                  <td>{formatDateTime(doc.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The user's case, read only, through the token the BFF holds: the cases list, or a case id from the ticket, then the
 * stored answers and the documents list. Nothing here changes data. A session that ran out goes back to the list.
 */
export function ReadOnlyCase(props: { access: BreakGlassOpen; onOver: (message: string) => void }) {
  const { access, onOver } = props;
  const [cases, setCases] = useState<CaseSummary[] | undefined>();
  const [caseInput, setCaseInput] = useState('');
  const [view, setView] = useState<CaseView | undefined>();
  const [error, setError] = useState<string | undefined>();

  const fail = useCallback(
    (e: unknown) =>
      sessionOver(e) ? onOver(breakGlassProblemText(e)) : setError(breakGlassProblemText(e)),
    [onOver],
  );

  useEffect(() => {
    let current = true;
    userCases(access.id).then(
      (list) => current && setCases(list),
      (e: unknown) => current && fail(e),
    );
    return () => {
      current = false;
    };
  }, [access.id, fail]);

  const show = useCallback(
    (caseId: string) => {
      setError(undefined);
      setView(undefined);
      loadCase(access.id, caseId).then(setView, fail);
    },
    [access.id, fail],
  );

  const submit = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      const id = caseInput.trim();
      if (!validUserId(id)) return setError('Enter a case id.');
      show(id);
    },
    [caseInput, show],
  );

  return (
    <section className="card" aria-label="Case, read only">
      <h2>Case, read only</h2>
      {cases && cases.length > 0 ? (
        <div className="row">
          {cases.map((c) => (
            <button key={c.id} type="button" className="btn" onClick={() => show(c.id)}>
              {c.taxYear ?? 'Case'} · {c.status ?? ''}
            </button>
          ))}
        </div>
      ) : null}
      {cases && cases.length === 0 ? (
        <p className="muted">
          No cases are listed for this account. Enter the case id from the ticket.
        </p>
      ) : null}
      <form className="row" onSubmit={submit} aria-label="Open a case by id">
        <label className="field">
          <span>Case id</span>
          <input
            type="text"
            value={caseInput}
            onChange={(e) => setCaseInput(e.target.value)}
            autoComplete="off"
          />
        </label>
        <button type="submit" className="btn">
          Show case
        </button>
      </form>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {view ? <CaseDetails view={view} /> : null}
    </section>
  );
}
