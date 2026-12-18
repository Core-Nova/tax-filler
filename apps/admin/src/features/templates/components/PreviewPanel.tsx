import { useState } from 'react';
import { useTemplatePreview } from '../hooks/useTemplates';
import { type EmailTemplate, LOCALE_LABELS, type Locale } from '../model/template';
import { ParamTable } from './ParamTable';
import { TestSend } from './TestSend';

interface PreviewPanelProps {
  template: EmailTemplate;
  locale: Locale;
  onLocale: (locale: Locale) => void;
}

/** The rendered sample mail: subject, the HTML in a sandboxed frame (no scripts, no same origin) or the plain text. */
export function PreviewPanel({ template, locale, onLocale }: PreviewPanelProps) {
  const preview = useTemplatePreview(template.name, locale);
  const [plain, setPlain] = useState(false);
  return (
    <div className="card" data-testid="preview">
      <h2>{template.name}</h2>
      <div className="row">
        <label className="field">
          <span>Language</span>
          <select value={locale} onChange={(e) => onLocale(e.target.value as Locale)}>
            {template.locales.map((code) => (
              <option key={code} value={code}>
                {LOCALE_LABELS[code]}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn" onClick={() => setPlain(!plain)}>
          {plain ? 'Show HTML' : 'Show plain text'}
        </button>
        <TestSend name={template.name} locale={locale} />
      </div>
      <p className="muted">Sample values only; no real person’s data is used.</p>
      {preview.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {preview.status === 'failed' ? (
        <p className="error" role="alert">
          {preview.message}
        </p>
      ) : null}
      {preview.status === 'ready' ? (
        <>
          <p>
            Subject: <strong data-testid="subject">{preview.data.subject}</strong>
          </p>
          {plain ? (
            <pre data-testid="plain">{preview.data.text}</pre>
          ) : (
            <iframe
              title={`Preview of ${template.name} in ${LOCALE_LABELS[locale]}`}
              sandbox=""
              srcDoc={preview.data.html}
              style={{ width: '100%', minHeight: 420, border: '1px solid var(--border, #ccc)' }}
            />
          )}
        </>
      ) : null}
      <ParamTable params={template.params} />
    </div>
  );
}
