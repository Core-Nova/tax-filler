import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { apiGet, apiRequest } from '../../../api/typed';
import type { Requester } from '../../../api/typed';

/** `GET /api/v1/account/phone`: the number and whether it is verified; 404 while `identity.phone_number` is off server-side. */
export const phoneQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.account.phone(),
    queryFn: () => apiGet(api, '/api/v1/account/phone'),
    staleTime: STALE_MS.live,
  });

/** `GET /api/v1/notifications/preferences/texts`: the Viber opt-in, the stop switch and whether a number is verified. */
export const textSettingsQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.account.textSettings(),
    queryFn: () => apiGet(api, '/api/v1/notifications/preferences/texts'),
    staleTime: STALE_MS.live,
  });

/** Sets the number and texts a code. 403 `reauthentication_required`, 400 `invalid_phone`/`same_phone`, 429 `too_many_requests`. */
export const setPhone = (api: Requester, number: string) =>
  apiRequest(api, 'put', '/api/v1/account/phone', { body: { number } });

/** A new code for the number waiting for one. 409 `no_pending_phone`, 429 `too_many_requests`. */
export const resendPhoneCode = (api: Requester) =>
  apiRequest(api, 'post', '/api/v1/account/phone/code');

/** The 6 digits. 400 `invalid_code`, 429 `too_many_attempts` (the code ended). */
export const confirmPhone = (api: Requester, code: string) =>
  apiRequest(api, 'post', '/api/v1/account/phone/confirm', { body: { code } });

export const removePhone = (api: Requester) => apiRequest(api, 'delete', '/api/v1/account/phone');

/** One or both of the switches; 409 `no_phone` for `stopped` without a verified number. */
export const updateTextSettings = (
  api: Requester,
  body: { viberOptIn?: boolean; stopped?: boolean },
) => apiRequest(api, 'put', '/api/v1/notifications/preferences/texts', { body });
