import type { AcceptedDocument } from '@taxfiller/api-types';
import { useCallback, useEffect, useState } from 'react';
import { useAuth, useI18n } from '../../../providers';
import type { AccountantDocumentKey } from '../../legal';

type ShownVersions =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; versions: Partial<Record<AccountantDocumentKey, string>> };

/**
 * V46: the tick boxes of some accountant documents. The versions are those of the texts served to this person, so what
 * is sent is what could be read. After `outdated` the texts are read again and every box is unticked.
 */
export function useTermsChoice(documents: readonly AccountantDocumentKey[]) {
  const { api } = useAuth();
  const { lang } = useI18n();
  const [shown, setShown] = useState<ShownVersions>({ status: 'loading' });
  const [revision, setRevision] = useState(0);
  const [checked, setChecked] = useState<ReadonlySet<AccountantDocumentKey>>(new Set());
  const [asked, setAsked] = useState(false);
  const [isOutdated, setOutdated] = useState(false);
  const wanted = documents.join(',');

  useEffect(() => {
    let alive = true;
    const keys = wanted ? (wanted.split(',') as AccountantDocumentKey[]) : [];
    setShown({ status: 'loading' });
    Promise.all(keys.map((key) => api.legalDocument(key, lang, revision)))
      .then((texts) => {
        if (!alive) return;
        const versions = Object.fromEntries(keys.map((key, i) => [key, texts[i]?.version]));
        setShown({ status: 'ready', versions });
      })
      .catch(() => {
        if (alive) setShown({ status: 'error' });
      });
    return () => {
      alive = false;
    };
  }, [api, lang, revision, wanted]);

  const toggle = useCallback((key: AccountantDocumentKey) => {
    setChecked((before) => {
      const next = new Set(before);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }, []);

  /** The acceptances to send, or null when a box is missing (the boxes then say so) or the texts are not loaded. */
  const collect = useCallback((): AcceptedDocument[] | null => {
    setAsked(true);
    if (shown.status !== 'ready' || documents.some((key) => !checked.has(key))) return null;
    return documents.map((document) => ({ document, version: shown.versions[document] ?? '' }));
  }, [documents, shown, checked]);

  const outdated = useCallback(() => {
    setOutdated(true);
    setAsked(false);
    setChecked(new Set());
    setRevision((n) => n + 1);
  }, []);

  const reload = useCallback(() => {
    setRevision((n) => n + 1);
  }, []);

  return { documents, shown, checked, asked, isOutdated, toggle, collect, outdated, reload };
}

export type TermsChoice = ReturnType<typeof useTermsChoice>;
