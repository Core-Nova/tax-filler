import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { errorCodeOf, hasStatus } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import type { MessageKey } from '../../../i18n/messages';
import { useAuth, useI18n } from '../../../providers';
import {
  helpArticleQuery,
  helpArticlesQuery,
  sendSupportRequest,
  supportRequestsQuery,
} from '../api/helpQueries';
import {
  type HelpArticle,
  type HelpArticleSummary,
  type NewSupportRequest,
  type SupportCategory,
  type SupportRequest,
  toRequest,
} from '../model/help';

export type Loaded<T> =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'error' }
  | { status: 'ready'; data: T };

/** A query's state for a screen: a 404 is "missing" (an unpublished article), anything else failed is "error". */
function loadedOf<T>(query: { data: T | undefined; isError: boolean; error: unknown }): Loaded<T> {
  if (query.data !== undefined) return { status: 'ready', data: query.data };
  if (query.isError) return { status: hasStatus(query.error, 404) ? 'missing' : 'error' };
  return { status: 'loading' };
}

/** Published articles in the person's language whose title holds [q]. */
export function useHelpArticles(q: string) {
  const { api } = useAuth();
  const { lang } = useI18n();
  const query = useQuery(helpArticlesQuery(api, lang, q.trim()));
  const state = loadedOf<HelpArticleSummary[]>({ ...query, data: query.data?.articles });
  return { state, reload: () => void query.refetch() };
}

/** One published article in the person's language. */
export function useHelpArticle(slug: string) {
  const { api } = useAuth();
  const { lang } = useI18n();
  const query = useQuery(helpArticleQuery(api, slug, lang));
  return { state: loadedOf<HelpArticle>(query), reload: () => void query.refetch() };
}

/** The person's own support requests and the form that sends a new one. Errors are message keys or API codes. */
export function useSupportRequests() {
  const { api } = useAuth();
  const query = useQuery(supportRequestsQuery(api));
  const [category, setCategory] = useState<SupportCategory | undefined>(undefined);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState<MessageKey | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [sent, setSent] = useState(false);

  const mutation = useApiMutation({
    mutationFn: (body: NewSupportRequest) => sendSupportRequest(api, body),
    invalidates: [queryKeys.help.requests()],
  });

  const send = useCallback(async () => {
    setError(undefined);
    setSent(false);
    const request = toRequest(category, message);
    setProblem(request.ok ? undefined : request.error);
    if (!request.ok) return;
    try {
      await mutation.mutateAsync(request.value);
      setMessage('');
      setCategory(undefined);
      setSent(true);
    } catch (e) {
      setError(errorCodeOf(e));
    }
  }, [category, message, mutation]);

  return {
    state: loadedOf<SupportRequest[]>({ ...query, data: query.data?.requests }),
    reload: () => void query.refetch(),
    category,
    setCategory,
    message,
    setMessage,
    problem,
    error,
    sent,
    sending: mutation.isPending,
    send,
  };
}
