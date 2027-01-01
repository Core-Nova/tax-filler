import { useCallback, useMemo } from 'react';
import { sofiaDay } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { type CoveringRow, coveringRows } from '../model/covering';
import { absenceRows } from '../model/team';
import { useFirm } from './FirmProvider';
import { useLiveRefresh } from './FirmLive';
import { itemsOfLoad, useRecords } from './useRecordCalls';

/** The live event types that change who covers whom. */
const LIVE_TYPES = ['absence', 'member'];

/**
 * The colleagues the signed-in member covers today (AF05), from the Team data (members and absences of
 * identity-service). Empty while it loads, when a read fails or when there is nothing to cover, so the sidebar and More
 * show no "Covering" section then.
 */
export function useCovering(): CoveringRow[] {
  const { me } = useFirm();
  const copyOf = useCopy();
  const members = useRecords('members', { limit: 100 }, 'covering');
  const absences = useRecords('absences', { limit: 100 }, 'covering');
  const reloadMembers = members.reload;
  const reloadAbsences = absences.reload;
  const reload = useCallback(() => {
    reloadMembers();
    reloadAbsences();
  }, [reloadMembers, reloadAbsences]);
  useLiveRefresh(reload, LIVE_TYPES);
  const today = sofiaDay(new Date());
  return useMemo(
    () =>
      coveringRows(
        itemsOfLoad(members.state),
        absenceRows(itemsOfLoad(absences.state)),
        me.memberId,
        today,
        (n) => copyOf('firm.member.numbered', { n: String(n) }),
      ),
    [members.state, absences.state, me.memberId, today, copyOf],
  );
}
