import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { errorCodeOf, hasStatus } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAnnounce } from '../../../components/announcer';
import { apiRequest } from '../../../api/typed';
import { useAuth, useI18n } from '../../../providers';
import { emailPreferencesQuery } from '../api/accountQueries';
import { type EmailCategory, orderCategories } from '../model/emailPreferences';

export type EmailPreferencesState =
  | { status: 'loading' }
  | { status: 'hidden' }
  | { status: 'error' }
  | { status: 'ready'; categories: EmailCategory[] };

/**
 * The e-mail categories of the account (U11) and the switch of each optional one. 404 (flag off) or 403 (someone acting for
 * the owner) hides the section. The answer of a change is the new state of every category. Errors are codes for `errorText`.
 */
export function useEmailPreferences() {
  const { api } = useAuth();
  const { t } = useI18n();
  const announce = useAnnounce();
  const client = useQueryClient();
  const query = useQuery(emailPreferencesQuery(api));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();

  const load = useCallback(() => void query.refetch(), [query.refetch]);
  const state: EmailPreferencesState = query.data
    ? { status: 'ready', categories: orderCategories(query.data.categories) }
    : query.isError
      ? { status: hasStatus(query.error, 403, 404) ? 'hidden' : 'error' }
      : { status: 'loading' };

  const send = useApiMutation({
    mutationFn: (settings: { category: string; enabled: boolean }[]) =>
      apiRequest(api, 'put', '/api/v1/notifications/email-preferences', { body: { settings } }),
    onSuccess: (answer) => void client.setQueryData(queryKeys.account.emailPreferences(), answer),
  });

  const toggle = useCallback(
    async (category: string, enabled: boolean) => {
      setBusy(category);
      setError(undefined);
      try {
        await send.mutateAsync([{ category, enabled }]);
        announce(t('emailPrefs.saved'));
      } catch (e) {
        setError(errorCodeOf(e));
        if (hasStatus(e, 400, 404)) load();
      } finally {
        setBusy(null);
      }
    },
    [send, announce, t, load],
  );

  return { state, busy, error, toggle, reload: load };
}
