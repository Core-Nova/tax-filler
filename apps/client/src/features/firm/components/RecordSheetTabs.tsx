import type { RecordEnvelope, RecordType } from '@taxfiller/api-types';
import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { useI18n, useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { RecordPanel } from '../../records';
import { HistoryList, LockBanner, StatusChip } from '../../records/components/PanelParts';
import { useDirectory } from '../hooks/useDirectory';
import { useFirm } from '../hooks/FirmProvider';
import { useComments } from '../hooks/useJobReview';
import { useCopy } from '../../../i18n/useCopy';
import { REVIEW_MOVES } from '../model/jobReview';
import { REGISTRATION_MOVES, panelFields } from '../model/registrations';
import { commentRef, nextSteps } from '../model/recordSheet';
import { CommentsCard } from './JobReview';
import { JobReviewSection } from './JobReviewSection';
import { RegistrationSection } from './RegistrationSheet';
import { InvoiceActions } from './InvoiceActions';
import { InboxToolsSection } from './InboxToolsSection';
import { PoaTextSection } from './PoaTextSection';
import { TimerCard } from './TimerControl';
import { LoadGate } from './FirmParts';
import { SheetTabBar } from './SideSheet';
import { fieldsFor } from '../model/recordFields';
import { eventTypeOf, isAbout } from '../model/live';
import { useLiveRefresh } from '../hooks/FirmLive';
import { useRecord } from '../hooks/useRecord';
import { useLoad } from '../../../api/query/useLoad';
import { kindOf } from '../model/workflows';
import { WorkflowKindHow } from './WorkflowKindHow';
import type { SheetData } from '../model/sheetData';
import { SHEET_TABS, type SheetTab } from '../model/recordSheet';

/** Moves that need input of their own, so the panel's plain button cannot make them (V50). */
const INVOICE_MOVES = ['issue', 'credit'];

/** Details: the record panel with its next steps and edit (history has its own tab), and what the full screen adds. */
export function DetailsTab({ data }: { data: SheetData }) {
  const { lang } = useI18n();
  const { type, record, fields, onSave, onAction, onReload } = data;
  const registration = type === 'registrations';
  return (
    <View style={{ gap: space.lg }}>
      <RecordPanel
        record={record}
        fields={registration ? panelFields(record, fields) : fields}
        onSave={onSave}
        onAction={onAction}
        onReload={onReload}
        language={lang}
        {...(type === 'jobs' ? { hideActions: REVIEW_MOVES } : {})}
        {...(registration ? { hideActions: REGISTRATION_MOVES } : {})}
        {...(type === 'invoices' ? { hideActions: INVOICE_MOVES } : {})}
      />
      {type === 'invoices' ? <InvoiceActions record={record} onDone={onReload} /> : null}
      {type === 'jobs' || type === 'tasks' ? (
        <TimerCard target={type === 'jobs' ? { jobId: record.id } : { taskId: record.id }} />
      ) : null}
      {type === 'jobs' ? (
        <JobReviewSection
          record={record}
          onAction={onAction}
          onReload={onReload}
          withComments={false}
        />
      ) : null}
      {registration ? <RegistrationSection data={data} /> : null}
      {type === 'poas' ? <PoaTextSection id={record.id} version={record.version} /> : null}
      {type === 'triage-items' ? <InboxToolsSection item={record} onReload={onReload} /> : null}
    </View>
  );
}

function ThreadTab({ type, id }: { type: RecordType; id: string }) {
  const { me } = useFirm();
  const directory = useDirectory();
  const ref = commentRef(type, id) ?? '';
  const comments = useComments(id, directory.people, ref);
  return (
    <CommentsCard
      load={comments.state}
      items={comments.items}
      people={directory.people}
      authorName={(who) =>
        who === me.memberId
          ? (me.displayName ?? directory.memberName(who))
          : directory.memberName(who)
      }
      busy={comments.busy}
      notice={comments.notice}
      onSend={comments.send}
      onRetry={comments.reload}
      internal={type === 'triage-items'}
    />
  );
}

/** Comments: the thread the client already reads for jobs and inbox items; other records have none. */
export function CommentsTab({ type, id }: { type: RecordType; id: string }) {
  const copyOf = useCopy();
  if (commentRef(type, id) === null) {
    return <Text testID="sheet-no-comments">{copyOf('firm.sheet.noComments')}</Text>;
  }
  return <ThreadTab type={type} id={id} />;
}

/** History: the change lines of the record, newest first. */
export function HistoryTab({ data }: { data: SheetData }) {
  const { lang } = useI18n();
  return <HistoryList history={data.history} fields={data.fields} language={lang} />;
}

/**
 * The Workflows page's explanation of the record's kind (AF52), its own status marked; nothing while it loads or when
 * the read fails, so the tab still shows what the envelope says.
 */
function KindExplanation({ type, current }: { type: RecordType; current: string }) {
  const { api } = useFirm();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const router = useRouter();
  const view = useLoad(() => api.workflows(), lang);
  const kind = view.state.status === 'ready' ? kindOf(view.state.data, type) : undefined;
  if (!kind) return null;
  return (
    <View style={{ gap: space.sm }} testID="sheet-how-kind">
      <WorkflowKindHow kind={kind} current={current} />
      <LinkButton
        align="flex-start"
        testID="sheet-how-all"
        label={copyOf('firm.wf.how.all')}
        onPress={() => router.push(toHref(`/firm/workflows?tab=lifecycles&kind=${type}`))}
      />
    </View>
  );
}

/** How it works: the state the record is in, the next steps the server allows now and what its kind's statuses mean. */
export function HowTab({ type, record }: { type: RecordType; record: RecordEnvelope }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const steps = nextSteps(record);
  return (
    <View style={{ gap: space.md }} testID="sheet-how">
      <Text>{copyOf('firm.sheet.how.intro')}</Text>
      <StatusChip status={record.status} />
      <Text color={colors.textSecondary}>
        {copyOf('firm.sheet.how.status', { status: record.status.label ?? record.status.key })}
      </Text>
      {record.lock ? <LockBanner lock={record.lock} language={lang} /> : null}
      <Text variant="label" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.sheet.how.steps')}
      </Text>
      {steps.length === 0 ? <Text>{copyOf('firm.sheet.how.none')}</Text> : null}
      {steps.map((step) => (
        <Text key={step.key} testID="sheet-step">
          {step.label ?? copyOf(`record.action.${step.key}`)}
        </Text>
      ))}
      <Text color={colors.textSecondary}>{copyOf('firm.sheet.how.where')}</Text>
      <KindExplanation type={type} current={record.status.key} />
    </View>
  );
}

/** The four tabs of a record, on the side sheet and on the phone's full screen alike. */
export function RecordTabBar({ tab, onTab }: { tab: SheetTab; onTab: (tab: SheetTab) => void }) {
  const copyOf = useCopy();
  return (
    <SheetTabBar
      tabs={SHEET_TABS.map((key) => ({ key, label: copyOf(`firm.sheet.tab.${key}`) }))}
      selected={tab}
      label={copyOf('firm.sheet.tabs')}
      onSelect={(key) => onTab(key as SheetTab)}
    />
  );
}

function TabPanel({ tab, data }: { tab: SheetTab; data: SheetData }) {
  const { type, record } = data;
  if (tab === 'comments') return <CommentsTab type={type} id={record.id} />;
  if (tab === 'history') return <HistoryTab data={data} />;
  if (tab === 'how') return <HowTab type={type} record={record} />;
  return <DetailsTab data={data} />;
}

/** Reads the record (and keeps it fresh from live events) and shows the chosen tab; `onGone` runs when it is gone. */
export function RecordTabsBody({
  type,
  id,
  tab,
  onGone,
}: {
  type: RecordType;
  id: string;
  tab: SheetTab;
  onGone: () => void;
}) {
  const loaded = useRecord(type, id, onGone);
  useLiveRefresh(loaded.reload, [eventTypeOf(type) ?? type], (event) => isAbout(event, type, id));
  return (
    <LoadGate load={loaded.state} onRetry={loaded.reload}>
      {({ record, history }) => (
        <TabPanel
          tab={tab}
          data={{
            type,
            record,
            history,
            fields: fieldsFor(type, record),
            onSave: loaded.onSave,
            onAction: loaded.onAction,
            onReload: loaded.reload,
          }}
        />
      )}
    </LoadGate>
  );
}
