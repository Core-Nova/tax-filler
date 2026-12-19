import { useCallback, useState } from 'react';
import { getArticle, setArticleStatus } from '../api/helpcenterApi';
import { useArticles } from '../hooks/useHelpcenter';
import {
  type Article,
  type ArticleSummary,
  LANGUAGE_LABELS,
  helpProblemText,
  when,
} from '../model/helpcenter';
import { ArticleEditor } from './ArticleEditor';

type Editing = { kind: 'none' } | { kind: 'new' } | { kind: 'edit'; article: Article };

function ArticleTable(props: {
  items: ArticleSummary[];
  busy: boolean;
  onEdit: (item: ArticleSummary) => void;
  onToggle: (item: ArticleSummary) => void;
}) {
  if (props.items.length === 0) return <p className="muted">No articles yet.</p>;
  return (
    <div className="table-wrap">
      <table>
        <caption className="visually-hidden">Help articles</caption>
        <thead>
          <tr>
            <th scope="col">Title</th>
            <th scope="col">Address</th>
            <th scope="col">Language</th>
            <th scope="col">Category</th>
            <th scope="col">Status</th>
            <th scope="col">Changed</th>
            <th scope="col">
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {props.items.map((item) => (
            <tr key={item.id} data-testid="article-row">
              <th scope="row">{item.title}</th>
              <td>{item.slug}</td>
              <td>{LANGUAGE_LABELS[item.language]}</td>
              <td>{item.category}</td>
              <td>
                <span className={item.status === 'published' ? 'chip good' : 'chip warn'}>
                  {item.status === 'published' ? 'Published' : 'Draft'}
                </span>
              </td>
              <td>{when(item.updatedAt)}</td>
              <td className="row">
                <button
                  type="button"
                  className="btn"
                  onClick={() => props.onEdit(item)}
                  disabled={props.busy}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => props.onToggle(item)}
                  disabled={props.busy}
                >
                  {item.status === 'published' ? 'Unpublish' : 'Publish'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The Help articles page (OP08, ADMIN): every article in both languages, write a draft, edit, publish, unpublish. */
export function ArticlesScreen() {
  const { state, reload } = useArticles();
  const [editing, setEditing] = useState<Editing>({ kind: 'none' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (e) {
      setError(helpProblemText(e));
    } finally {
      setBusy(false);
    }
  }, []);

  const edit = useCallback(
    (item: ArticleSummary) =>
      run(async () => setEditing({ kind: 'edit', article: await getArticle(item.id) })),
    [run],
  );
  const toggle = useCallback(
    (item: ArticleSummary) =>
      run(async () => {
        await setArticleStatus(item.id, item.status === 'published' ? 'unpublish' : 'publish');
        reload();
      }),
    [run, reload],
  );
  const saved = useCallback(() => {
    setEditing({ kind: 'none' });
    reload();
  }, [reload]);

  return (
    <>
      <h1>Help articles</h1>
      <p className="muted">
        Articles people read in the app under Help. A draft stays hidden until it is published; each
        language is its own article.
      </p>
      <div className="row">
        <button
          type="button"
          className="btn primary"
          onClick={() => setEditing({ kind: 'new' })}
          disabled={busy}
        >
          New article
        </button>
      </div>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {editing.kind !== 'none' ? (
        <ArticleEditor
          key={editing.kind === 'edit' ? editing.article.id : 'new'}
          article={editing.kind === 'edit' ? editing.article : undefined}
          onSaved={saved}
          onCancel={() => setEditing({ kind: 'none' })}
        />
      ) : null}
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'failed' ? (
        <p className="error" role="alert">
          {state.message}
        </p>
      ) : null}
      {state.status === 'ready' ? (
        <ArticleTable items={state.data} busy={busy} onEdit={edit} onToggle={toggle} />
      ) : null}
    </>
  );
}
