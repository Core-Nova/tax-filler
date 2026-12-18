import { type Href, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { useCopy } from '../hooks/useCopy';
import { useFirm } from '../hooks/FirmProvider';
import { useLoad } from '../hooks/useLoad';
import { useLiveRefresh } from '../hooks/FirmLive';
import { useI18n } from '../../../providers';
import { FirmFrame, LoadGate } from './FirmParts';
import { TodayView } from './TodayView';

/** The Today tab. */
export function TodayScreen() {
  const { api } = useFirm();
  const router = useRouter();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const { state, reload } = useLoad(() => api.today(), lang);
  useLiveRefresh(reload, ['job', 'triage-item', 'approval', 'deadline', 'timesheet', 'invoice']);
  const open = useCallback(
    (type: string, id: string) => router.push(`/firm/record/${type}/${id}` as Href),
    [router],
  );
  const seeAll = useCallback(() => router.push('/firm/hand-back' as Href), [router]);
  return (
    <FirmFrame title={copyOf('firm.today.title')}>
      <LoadGate load={state} onRetry={reload}>
        {(screen) => <TodayView screen={screen} onRetry={reload} onOpen={open} onSeeAll={seeAll} />}
      </LoadGate>
    </FirmFrame>
  );
}
