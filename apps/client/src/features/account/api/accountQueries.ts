import { queryOptions } from '@tanstack/react-query';
import { apiGet } from '../../../api/typed';
import type { Requester } from '../../../api/typed';
import { STALE_MS } from '../../../api/query/queryClient';
import { queryKeys } from '../../../api/query/keys';

/** `GET /api/v1/account/sessions`: the signed-in devices; always read fresh, a device may have signed out meanwhile. */
export const sessionsQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.account.sessions(),
    queryFn: () => apiGet(api, '/api/v1/account/sessions'),
    staleTime: STALE_MS.live,
  });

/** `GET /api/v1/account/consents`: each purpose with the version in force and the decisions. */
export const consentsQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.account.consents(),
    queryFn: () => apiGet(api, '/api/v1/account/consents'),
    staleTime: STALE_MS.live,
  });

/** `GET /api/v1/account/sign-in-methods`: the ways in (404 while Google sign-in is off). */
export const signInMethodsQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.account.signInMethods(),
    queryFn: () => apiGet(api, '/api/v1/account/sign-in-methods'),
    staleTime: STALE_MS.live,
  });

/** `GET /api/v1/notifications/email-preferences`: e-mail per category (U11); 404 while the flag is off. */
export const emailPreferencesQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.account.emailPreferences(),
    queryFn: () => apiGet(api, '/api/v1/notifications/email-preferences'),
    staleTime: STALE_MS.live,
  });
