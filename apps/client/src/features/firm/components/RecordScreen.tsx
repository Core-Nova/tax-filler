import type { RecordType } from '@taxfiller/api-types';
import { type Href, Redirect, useRouter } from 'expo-router';
import { useCallback, useContext } from 'react';
import { ScrollView } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { useI18n } from '../../../providers';
import { RecordPanel } from '../../records';
import { SheetFrameContext } from '../hooks/useOpenRecord';
import { sheetHref } from '../model/recordSheet';
import { useCopy } from '../hooks/useCopy';
import { useRecord } from '../hooks/useRecord';
import { fieldsFor, openableType } from '../model/recordFields';
import { REVIEW_MOVES } from '../model/jobReview';
import { InboxToolsSection } from './InboxToolsSection';
import { JobReviewSection } from './JobReviewSection';
import { TimerCard } from './TimerControl';
import { isAbout } from '../model/live';
import { useLiveRefresh } from '../hooks/FirmLive';
import { eventTypeOf } from '../model/live';
import { FirmFrame, LoadGate } from './FirmParts';

function LoadedRecord({ type, id }: { type: RecordType; id: string }) {
  const router = useRouter();
  const { lang } = useI18n();
  const goBack = useCallback(() => router.back(), [router]);
  const loaded = useRecord(type, id, goBack);
  useLiveRefresh(loaded.reload, [eventTypeOf(type) ?? type], (event) => isAbout(event, type, id));
  return (
    <LoadGate load={loaded.state} onRetry={loaded.reload}>
      {({ record, history }) => (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 16 }}>
          <RecordPanel
            record={record}
            fields={fieldsFor(type, record)}
            history={history}
            onSave={loaded.onSave}
            onAction={loaded.onAction}
            onReload={loaded.reload}
            language={lang}
            {...(type === 'jobs' ? { hideActions: REVIEW_MOVES } : {})}
          />
          {type === 'jobs' || type === 'tasks' ? (
            <TimerCard target={type === 'jobs' ? { jobId: id } : { taskId: id }} />
          ) : null}
          {type === 'jobs' ? (
            <JobReviewSection record={record} onAction={loaded.onAction} onReload={loaded.reload} />
          ) : null}
          {type === 'triage-items' ? (
            <InboxToolsSection item={record} onReload={loaded.reload} />
          ) : null}
        </ScrollView>
      )}
    </LoadGate>
  );
}

/** A firm record on its own full screen: the record panel with its next steps, edit and history. */
export function RecordScreen({ type, id }: { type: string; id: string }) {
  const router = useRouter();
  const copyOf = useCopy();
  const known = openableType(type);
  // In the wide frame a record has no full screen: an old address (a link, a bookmark) opens the sheet over Today.
  if (useContext(SheetFrameContext) && known) {
    return <Redirect href={sheetHref('/firm', known, id) as Href} />;
  }
  return (
    <FirmFrame
      title={copyOf('firm.record.title')}
      header={
        <LinkButton
          testID="record-back"
          align="flex-start"
          label={copyOf('firm.back')}
          onPress={() => router.back()}
        />
      }
    >
      {known ? (
        <LoadedRecord type={known} id={id} />
      ) : (
        <Text testID="record-unknown">{copyOf('firm.record.notFound')}</Text>
      )}
    </FirmFrame>
  );
}
