import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { errorCodeOf, hasStatus } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAnnounce } from '../../../components/announcer';
import type { MessageKey } from '../../../i18n/messages';
import { useAuth, useI18n } from '../../../providers';
import { textSettingsQuery, updateTextSettings } from '../api/phoneApi';

export interface TextSettings {
  viberOptIn: boolean;
  stopped: boolean;
  hasPhone: boolean;
}

export type TextSettingsLoad =
  | { status: 'loading' }
  | { status: 'hidden' }
  | { status: 'error' }
  | { status: 'ready'; settings: TextSettings };

/**
 * The Viber opt-in and the stop switch (AF21). The server keeps both; a switch shows the new state only after the server
 * answered. 404 hides the section. Errors are codes for `phone.error.*` or `errorText`.
 */
export function useTextSettings() {
  const { api } = useAuth();
  const { t } = useI18n();
  const announce = useAnnounce();
  const query = useQuery(textSettingsQuery(api));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const update = useApiMutation({
    mutationFn: (body: { viberOptIn?: boolean; stopped?: boolean }) =>
      updateTextSettings(api, body),
    invalidates: [queryKeys.account.textSettings()],
  });

  const load: TextSettingsLoad = query.data
    ? { status: 'ready', settings: query.data }
    : query.isError
      ? { status: hasStatus(query.error, 403, 404) ? 'hidden' : 'error' }
      : { status: 'loading' };

  const change = useCallback(
    async (body: { viberOptIn?: boolean; stopped?: boolean }, saved: MessageKey) => {
      setBusy(true);
      setError(undefined);
      try {
        await update.mutateAsync(body);
        announce(t(saved));
      } catch (e) {
        setError(errorCodeOf(e));
      } finally {
        setBusy(false);
      }
    },
    [update, announce, t],
  );

  return {
    load,
    busy,
    error,
    reload: useCallback(() => void query.refetch(), [query.refetch]),
    setViber: useCallback(
      (on: boolean) => change({ viberOptIn: on }, on ? 'phone.viber.nowOn' : 'phone.viber.nowOff'),
      [change],
    ),
    setStopped: useCallback(
      (stopped: boolean) =>
        change({ stopped }, stopped ? 'phone.stop.nowStopped' : 'phone.stop.nowAllowed'),
      [change],
    ),
  };
}
