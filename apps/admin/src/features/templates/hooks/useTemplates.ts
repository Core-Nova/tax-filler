import { useEffect, useState } from 'react';
import { listTemplates, previewTemplate } from '../api/templatesApi';
import {
  type EmailTemplate,
  type Locale,
  type TemplatePreview,
  templateProblemText,
} from '../model/template';

export type Loaded<T> =
  { status: 'loading' } | { status: 'failed'; message: string } | { status: 'ready'; data: T };

/** The template list, once. */
export function useTemplateList(): Loaded<EmailTemplate[]> {
  const [state, setState] = useState<Loaded<EmailTemplate[]>>({ status: 'loading' });
  useEffect(() => {
    let current = true;
    listTemplates().then(
      (data) => current && setState({ status: 'ready', data }),
      (error: unknown) =>
        current && setState({ status: 'failed', message: templateProblemText(error) }),
    );
    return () => {
      current = false;
    };
  }, []);
  return state;
}

/** The preview of one template and language; loads again when either changes. */
export function useTemplatePreview(name: string, locale: Locale): Loaded<TemplatePreview> {
  const [state, setState] = useState<Loaded<TemplatePreview>>({ status: 'loading' });
  useEffect(() => {
    let current = true;
    setState({ status: 'loading' });
    previewTemplate(name, locale).then(
      (data) => current && setState({ status: 'ready', data }),
      (error: unknown) =>
        current && setState({ status: 'failed', message: templateProblemText(error) }),
    );
    return () => {
      current = false;
    };
  }, [name, locale]);
  return state;
}
