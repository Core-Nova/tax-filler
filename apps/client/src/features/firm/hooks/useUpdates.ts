import { useCallback } from 'react';
import { useI18n } from '../../../providers';
import { unreadCount } from '../model/updates';
import { useFirm } from './FirmProvider';
import { useLoad } from '../../../api/query/useLoad';

/**
 * The firm member's in-app notices (the inbox of the notification settings screen) for the Updates sheet and the
 * unread count on its opener. A failed read shows no count, never a zero. `markRead` reloads so the count follows.
 */
export function useUpdates() {
  const { api } = useFirm();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.inbox(), lang);
  const markRead = useCallback(
    async (id: string) => {
      await api.markNoticeRead(id);
      reload();
    },
    [api, reload],
  );
  const items = state.status === 'ready' ? state.data.items : [];
  return {
    state,
    items,
    unread: state.status === 'ready' ? unreadCount(items) : null,
    reload,
    markRead,
  };
}

export type Updates = ReturnType<typeof useUpdates>;
