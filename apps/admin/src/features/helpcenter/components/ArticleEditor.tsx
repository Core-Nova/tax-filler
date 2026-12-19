import { useCallback, useState } from 'react';
import { changeArticle, createArticle } from '../api/helpcenterApi';
import {
  type Article,
  type ArticleForm,
  EMPTY_FORM,
  LANGUAGE_LABELS,
  type Language,
  formOf,
  formProblem,
  helpProblemText,
} from '../model/helpcenter';

interface ArticleEditorProps {
  /** The article to change, or undefined for a new draft. */
  article: Article | undefined;
  onSaved: (article: Article) => void;
  onCancel: () => void;
}

/** The article form: a new draft, or new text for an existing article (address and language stay). */
export function ArticleEditor({ article, onSaved, onCancel }: ArticleEditorProps) {
  const [form, setForm] = useState<ArticleForm>(article ? formOf(article) : EMPTY_FORM);
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const set = useCallback(
    (key: keyof ArticleForm, value: string) => setForm((f) => ({ ...f, [key]: value })),
    [],
  );

  const save = useCallback(async () => {
    const problem = formProblem(form);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const text = { category: form.category, title: form.title, body: form.body };
      onSaved(article ? await changeArticle(article.id, text) : await createArticle(form));
    } catch (e) {
      setError(helpProblemText(e));
    } finally {
      setBusy(false);
    }
  }, [article, form, onSaved]);

  return (
    <section className="card" aria-label={article ? 'Edit article' : 'New article'}>
      <h2>{article ? 'Edit article' : 'New article'}</h2>
      <div className="row">
        <label className="field">
          <span>Address</span>
          <input
            type="text"
            value={form.slug}
            disabled={Boolean(article)}
            onChange={(e) => set('slug', e.target.value)}
          />
        </label>
        <label className="field">
          <span>Language</span>
          <select
            value={form.language}
            disabled={Boolean(article)}
            onChange={(e) => set('language', e.target.value as Language)}
          >
            {(Object.keys(LANGUAGE_LABELS) as Language[]).map((lang) => (
              <option key={lang} value={lang}>
                {LANGUAGE_LABELS[lang]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Category</span>
          <input
            type="text"
            value={form.category}
            onChange={(e) => set('category', e.target.value)}
          />
        </label>
      </div>
      <label className="field">
        <span>Title</span>
        <input type="text" value={form.title} onChange={(e) => set('title', e.target.value)} />
      </label>
      <label className="field">
        <span>Text (plain text; a blank line starts a new paragraph)</span>
        <textarea rows={12} value={form.body} onChange={(e) => set('body', e.target.value)} />
      </label>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="row">
        <button type="button" className="btn primary" onClick={save} disabled={busy}>
          {article ? 'Save' : 'Save as draft'}
        </button>
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </section>
  );
}
