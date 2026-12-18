import type { LegalDocument } from '@taxfiller/api-types';
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useAuth, useI18n } from '../../../providers';
import type { LegalDocumentKey } from '../model/documents';

export type LegalState =
  | { status: 'loading' }
  | { status: 'error'; code: string }
  | { status: 'ready'; document: LegalDocument };

/** One legal text in the app's language, read through the BFF without a session (V08). */
export function useLegalDocument(document: LegalDocumentKey) {
  const { api } = useAuth();
  const { lang } = useI18n();
  const [state, setState] = useState<LegalState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    api
      .legalDocument(document, lang)
      .then((text) => active && setState({ status: 'ready', document: text }))
      .catch(
        (e) =>
          active && setState({ status: 'error', code: e instanceof ApiError ? e.code : 'generic' }),
      );
    return () => {
      active = false;
    };
  }, [api, document, lang, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, retry };
}
