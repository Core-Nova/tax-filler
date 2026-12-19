import type { FirmScreen } from '@taxfiller/api-types';
import { type Href, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { useFlag } from '../../flags/useFlag';
import { useCopy } from '../../../i18n/useCopy';
import { useFirm } from '../hooks/FirmProvider';
import { type Load, useLoad } from '../../../api/query/useLoad';
import { useLiveRefresh } from '../hooks/FirmLive';
import { useToday } from '../hooks/useToday';
import { useI18n } from '../../../providers';
import { FirmFrame, LoadGate } from './FirmParts';
import { TodayView } from './TodayView';
import { useOpenRecord } from '../hooks/useOpenRecord';

/** The Today tab: read through GraphQL while flag `bff.graphql` is on (GQ04), else through REST. */
export function TodayScreen() {
  return useFlag('bff.graphql') ? <GraphqlToday /> : <RestToday />;
}

function RestToday() {
  const { api } = useFirm();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.today(), lang);
  return <TodayLoaded state={state} reload={reload} />;
}

function GraphqlToday() {
  const { lang } = useI18n();
  const { state, reload } = useToday(lang);
  return <TodayLoaded state={state} reload={reload} />;
}

function TodayLoaded({ state, reload }: { state: Load<FirmScreen>; reload: () => void }) {
  const router = useRouter();
  const openRecord = useOpenRecord();
  const copyOf = useCopy();
  useLiveRefresh(reload, ['job', 'triage-item', 'approval', 'deadline', 'timesheet', 'invoice']);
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
