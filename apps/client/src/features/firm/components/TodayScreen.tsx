import { type Href, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { useCopy } from '../../../i18n/useCopy';
import { useFirm } from '../hooks/FirmProvider';
import { useLoad } from '../../../api/query/useLoad';
import { useLiveRefresh } from '../hooks/FirmLive';
import { useI18n } from '../../../providers';
import { FirmFrame, LoadGate } from './FirmParts';
import { TodayView } from './TodayView';
import { useOpenRecord } from '../hooks/useOpenRecord';

/** The Today tab. */
export function TodayScreen() {
  const router = useRouter();
  const { api } = useFirm();
  const openRecord = useOpenRecord();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.today(), lang);
  useLiveRefresh(reload, [
    'job',
    'triage-item',
    'approval',
    'deadline',
    'timesheet',
    'invoice',
    'meeting',
  ]);
  const open = useCallback((type: string, id: string) => openRecord(type, id), [openRecord]);
  const seeAll = useCallback(() => router.push('/firm/hand-back' as Href), [router]);
  return (
    <FirmFrame title={copyOf('firm.today.title')}>
      <LoadGate load={state} onRetry={reload}>
        {(screen) => <TodayView screen={screen} onRetry={reload} onOpen={open} onSeeAll={seeAll} />}
      </LoadGate>
    </FirmFrame>
  );
}
