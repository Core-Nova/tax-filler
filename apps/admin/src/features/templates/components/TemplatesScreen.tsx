import { useCallback, useState } from 'react';
import { useTemplateList } from '../hooks/useTemplates';
import { type EmailTemplate, type Locale, categoryLabel } from '../model/template';
import { PreviewPanel } from './PreviewPanel';

function TemplateTable(props: {
  items: EmailTemplate[];
  selected: string | undefined;
  onOpen: (template: EmailTemplate) => void;
}) {
  return (
    <div className="table-wrap">
      <table>
        <caption className="visually-hidden">Email templates</caption>
        <thead>
          <tr>
            <th scope="col">Template</th>
            <th scope="col">Category</th>
            <th scope="col">Languages</th>
            <th scope="col">
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {props.items.map((item) => (
            <tr key={item.name} data-testid="template-row">
              <th scope="row">{item.name}</th>
              <td>{categoryLabel(item.category)}</td>
              <td>{item.locales.join(', ')}</td>
              <td>
                <button
                  type="button"
                  className="btn"
                  aria-pressed={props.selected === item.name}
                  onClick={() => props.onOpen(item)}
                >
                  Preview
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The Email templates page (X18): every template per language, a preview with sample values and a test send to oneself. */
export function TemplatesScreen() {
  const list = useTemplateList();
  const [open, setOpen] = useState<EmailTemplate | undefined>(undefined);
  const [locale, setLocale] = useState<Locale>('en');

  const openTemplate = useCallback(
    (template: EmailTemplate) => {
      setOpen(template);
      if (!template.locales.includes(locale)) setLocale(template.locales[0] ?? 'en');
    },
    [locale],
  );

  return (
    <>
      <h1>Email templates</h1>
      <p className="muted">
        Every email the platform sends, in each language, rendered with sample values.
      </p>
      {list.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {list.status === 'failed' ? (
        <p className="error" role="alert">
          {list.message}
        </p>
      ) : null}
      {list.status === 'ready' ? (
        <TemplateTable items={list.data} selected={open?.name} onOpen={openTemplate} />
      ) : null}
      {open ? <PreviewPanel template={open} locale={locale} onLocale={setLocale} /> : null}
    </>
  );
}
