import { type Href, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useI18n } from '../../../providers';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../hooks/useCopy';
import { useLoad } from '../hooks/useLoad';
import { useLiveRefresh } from '../hooks/FirmLive';
import { isoDay } from '../model/dates';
import { weekAt } from '../model/planner';
import { CalendarView } from './CalendarView';
import { FirmFrame, LoadGate } from './FirmParts';

/** The Calendar tab: the planner as an agenda list by day, one week at a time. */
export function CalendarScreen({ now = () => new Date() }: { now?: () => Date }) {
  const { api, me } = useFirm();
  const router = useRouter();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const [offset, setOffset] = useState(0);
  const { week } = weekAt(isoDay(now()), offset);
  const { state, reload } = useLoad(() => api.planner(week), `${lang}:${week}`);
  useLiveRefresh(reload, ['job', 'deadline', 'meeting', 'absence']);
  const open = useCallback(
    (type: string, id: string) => router.push(`/firm/record/${type}/${id}` as Href),
    [router],
  );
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
