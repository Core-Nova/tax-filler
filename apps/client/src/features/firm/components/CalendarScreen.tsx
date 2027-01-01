import { useCallback, useState } from 'react';
import { useI18n } from '../../../providers';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useLoad } from '../../../api/query/useLoad';
import { useLiveRefresh } from '../hooks/FirmLive';
import { CALENDAR_LAYERS } from '../model/calendar';
import { addDays, mondayOf, sofiaDay } from '../../../i18n/dates';
import { weekAt } from '../model/planner';
import { CalendarBoard } from './CalendarBoard';
import { CalendarView } from './CalendarView';
import { FirmFrame, LoadGate } from './FirmParts';
import { useOpenRecord } from '../hooks/useOpenRecord';

/** The planner as an agenda list by day, one week at a time: what the Calendar tab shows while `firm.calendar` is off. */
function PlannerCalendar({ now }: { now: () => Date }) {
  const { api, me } = useFirm();
  const openRecord = useOpenRecord();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const [offset, setOffset] = useState(0);
  const { week } = weekAt(sofiaDay(now()), offset);
  const { state, reload } = useLoad(() => api.planner(week), `${lang}:${week}`);
  useLiveRefresh(reload, ['job', 'deadline', 'meeting', 'absence']);
  const open = useCallback((type: string, id: string) => openRecord(type, id), [openRecord]);
  return (
    <FirmFrame title={copyOf('firm.calendar.title')}>
      <LoadGate load={state} onRetry={reload}>
        {(screen) => (
          <CalendarView
            screen={screen}
            memberId={me.memberId}
            week={week}
            isCurrent={offset === 0}
            onPrev={() => setOffset((o) => o - 1)}
            onNext={() => setOffset((o) => o + 1)}
            onToday={() => setOffset(0)}
            onRetry={reload}
            onOpen={open}
          />
        )}
      </LoadGate>
    </FirmFrame>
  );
}

/**
 * The Calendar tab (AF16): the merged calendar with meetings, deadlines and absences when the flag `firm.calendar` is on
 * for the firm; while it is off (or the calendar does not load) the plain planner agenda.
 */
export function CalendarScreen({ now = () => new Date() }: { now?: () => Date }) {
  const { api } = useFirm();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const today = sofiaDay(now());
  const probe = useLoad(
    () =>
      api.calendar({
        from: mondayOf(today),
        to: addDays(mondayOf(today), 6),
        scope: 'firm',
        layers: [...CALENDAR_LAYERS],
      }),
    `${lang}:probe`,
  );
  if (probe.state.status === 'error') return <PlannerCalendar now={now} />;
  return (
    <FirmFrame title={copyOf('firm.calendar.title')}>
      <LoadGate load={probe.state} onRetry={probe.reload}>
        {(first) => <CalendarBoard today={today} first={first} />}
      </LoadGate>
    </FirmFrame>
  );
}
