import type { DocumentText } from '@taxfiller/api-types';
import { useEffect, useState } from 'react';
import type { Api } from '../api/client';
import { useFlag } from '../features/flags/useFlag';

/** The recognised text of a scanned document (K27); undefined while loading and when none is kept. */
export function useDocumentText(
  api: Pick<Api, 'documentText'>,
  caseId: string | undefined,
  documentId: string | undefined,
): DocumentText | undefined {
  const on = useFlag('documents.recognized_text');
  const [text, setText] = useState<DocumentText | undefined>(undefined);
  useEffect(() => {
    setText(undefined);
    if (!on || !caseId || !documentId) return undefined;
    let live = true;
    api
      .documentText(caseId, documentId)
      .then((t) => {
        if (live) setText(t);
      })
      // an extra, never a blocker: without it the values are typed as before
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, caseId, documentId, on]);
  return text;
}
