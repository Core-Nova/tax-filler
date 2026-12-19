import { useFirm } from './FirmProvider';
import { useLiveRefresh } from './FirmLive';
import { useLoad } from '../../../api/query/useLoad';
import { unassignedCount } from '../model/triage';
import type { BadgeKind } from '../model/workspaceNav';

export type NavBadges = Partial<Record<BadgeKind, number>>;

/**
 * The counts on the sidebar items. `unassigned` is the Inbox list "new" from the same triage read the Inbox screen
 * makes (`unassignedCount`), so the badge and the list cannot disagree. A failed read shows no badge, never a zero.
 */
export function useNavBadges(): NavBadges {
  const { api } = useFirm();
  const { state, reload } = useLoad(() => api.triage());
  useLiveRefresh(reload, ['triage-item', 'message']);
  return state.status === 'ready' ? { unassigned: unassignedCount(state.data) } : {};
}
