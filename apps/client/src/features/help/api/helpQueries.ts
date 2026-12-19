import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { type Requester, apiGet, apiRequest } from '../../../api/typed';
import type { HelpLanguage, NewSupportRequest } from '../model/help';

/** `GET /api/v1/help/articles`: published articles in the person's language, filtered by title words (OP08). */
export const helpArticlesQuery = (api: Requester, lang: HelpLanguage, q: string) =>
  queryOptions({
    queryKey: queryKeys.help.articles(lang, q),
    queryFn: () => apiGet(api, '/api/v1/help/articles', { query: { lang, ...(q ? { q } : {}) } }),
    staleTime: STALE_MS.list,
  });

/** `GET /api/v1/help/articles/{slug}`: one published article. */
export const helpArticleQuery = (api: Requester, slug: string, lang: HelpLanguage) =>
  queryOptions({
    queryKey: queryKeys.help.article(slug, lang),
    queryFn: () =>
      apiGet(api, '/api/v1/help/articles/{slug}', { params: { slug }, query: { lang } }),
    staleTime: STALE_MS.list,
  });

/** `GET /api/v1/support/requests`: the person's own requests with the answers; read fresh, staff may have answered. */
export const supportRequestsQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.help.requests(),
    queryFn: () => apiGet(api, '/api/v1/support/requests'),
    staleTime: STALE_MS.live,
  });

/** `POST /api/v1/support/requests`: send a request; 409 `too_many_open_requests` after five that are not closed. */
export const sendSupportRequest = (api: Requester, body: NewSupportRequest) =>
  apiRequest(api, 'post', '/api/v1/support/requests', { body });
