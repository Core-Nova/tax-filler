import type { PenaltyRule, RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { toHref } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useLoad } from '../../../api/query/useLoad';
import { itemsOfLoad, useCalls, useRecords, useRecordWrites } from '../hooks/useRecordCalls';
import { sofiaDay } from '../../../i18n/dates';
import { can } from '../model/more';
import { startWorkHref } from '../model/startWork';
import {
  EMPTY_FORM,
  type RecurrenceKey,
  type RecurringGenerateResult,
  dueLine,
  formOf,
  ruleChoices,
  templateRow,
} from '../model/recurring';
import { CallNoticeLine, MoveButtons, Section } from './FileParts';
import { FirmFrame } from './FirmParts';
import { RecurringTemplateEditor } from './RecurringTemplateEditor';

/** One job template: name, how often, where its due date comes from, what each job gets, and its moves. */
function TemplateCard({
  record,
  rules,
  manage,
  busy,
  onEdit,
  onMove,
}: {
  record: RecordEnvelope;
  /** The calendar of the year, for the names of the due dates. */
  rules: PenaltyRule[];
  manage: boolean;
  busy: boolean;
  onEdit: (record: RecordEnvelope) => void;
  onMove: (record: RecordEnvelope, action: RecordAction, input?: Record<string, string>) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const { lang } = useI18n();
  const { me } = useFirm();
  const row = templateRow(record);
  const due = dueLine(row, rules, lang);
  return (
    <View style={{ gap: space.xs }} testID={`rec-${row.id}`}>
      <Text variant="answer">{row.name}</Text>
      <Text variant="caption" color={colors.textSecondary}>
        {`${copyOf(`firm.rec.recurrence.${row.recurrence}`)} · ${record.status.label ?? record.status.key}`}
      </Text>
      <Text variant="caption">{copyOf(due.key, due.values)}</Text>
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf(row.onDemand ? 'firm.rec.countsOnDemand' : 'firm.rec.counts', {
          steps: String(row.steps),
          tasks: String(row.tasks),
          lead: String(row.leadDays),
          documents: String(row.documents),
        })}
      </Text>
      {row.onDemand && !row.paused && can(me, 'job.write') ? (
        <SecondaryButton
          testID={`rec-start-${row.id}`}
          label={copyOf('firm.sug.start')}
          onPress={() => {
            router.push(toHref(startWorkHref({ service: row.serviceKey })));
          }}
        />
      ) : null}
      <MoveButtons record={record} busy={busy} label={(a) => a.label ?? a.key} onMove={onMove} />
      {manage ? (
        <SecondaryButton
          testID={`rec-edit-${row.id}`}
          label={copyOf('firm.rec.edit')}
          onPress={() => onEdit(record)}
        />
      ) : null}
    </View>
  );
}

/** "Make the jobs now" with what the last run made, and the calendar rules it could not find. */
function GeneratePanel() {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const [result, setResult] = useState<RecurringGenerateResult | 'failed' | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async () => {
    setBusy(true);
    try {
      setResult(await api.generateRecurring());
    } catch {
      setResult('failed');
    } finally {
      setBusy(false);
    }
  }, [api]);
  return (
    <Section
      id="rec-generate"
      title={copyOf('firm.rec.generate')}
      note={copyOf('firm.rec.generateNote')}
    >
      <PrimaryButton
        testID="rec-generate-run"
        label={copyOf('firm.rec.generate')}
        disabled={busy}
        onPress={run}
      />
      {result === 'failed' ? (
        <Text color={colors.error} accessibilityRole="alert" testID="rec-generate-failed">
          {copyOf('firm.rec.failed')}
        </Text>
      ) : null}
      {result && result !== 'failed' ? (
        <Text accessibilityRole="alert" testID="rec-generate-result">
          {copyOf('firm.rec.generated', {
            created: String(result.created),
            existing: String(result.existing),
          })}
        </Text>
      ) : null}
      {result && result !== 'failed' && result.missingRules.length > 0 ? (
        <Text color={colors.warning} testID="rec-generate-missing">
          {copyOf('firm.rec.missing', { rules: result.missingRules.join(', ') })}
        </Text>
      ) : null}
    </Section>
  );
}

/**
 * Recurring work (AF08, `/firm/recurring`): the firm's job templates with their moves, the editor for people who manage
 * the firm, and "make the jobs now". The deadlines offered come from this year's rule pack (the penalties view of the
 * same calendar). A 404 of the list means the flag `firm.recurring_work` is off for the firm.
 */
export function RecurringWorkScreen() {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { api, me } = useFirm();
  const manage = can(me, 'firm.manage');
  const [editing, setEditing] = useState<RecordEnvelope | 'new' | null>(null);
  const list = useRecords('job-templates', { limit: 100 });
  const year = Number(sofiaDay(new Date()).slice(0, 4));
  const calendar = useLoad(
    () => (manage ? api.penalties(year) : Promise.resolve(null)),
    `${lang}|${year}`,
  );
  const rules = calendar.state.status === 'ready' ? (calendar.state.data?.rules ?? []) : [];
  const calls = useCalls(list.reload);
  const writes = useRecordWrites('job-templates', calls);
  const save = useCallback(
    async (body: Record<string, unknown>) => {
      const done =
        editing && editing !== 'new' ? await writes.edit(editing, body) : await writes.create(body);
      if (done) setEditing(null);
    },
    [editing, writes],
  );
  const rulesFor = useCallback(
    (recurrence: RecurrenceKey) => ruleChoices(rules, recurrence, lang),
    [rules, lang],
  );
  if (list.state.status === 'error' && list.state.code === 'not_found') {
    return (
      <FirmFrame title={copyOf('firm.rec.title')}>
        <Text testID="rec-off" color={colors.textSecondary}>
          {copyOf('firm.rec.off')}
        </Text>
      </FirmFrame>
    );
  }
  const items = itemsOfLoad(list.state);
  return (
    <FirmFrame title={copyOf('firm.rec.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <Section
          id="rec-templates"
          title={copyOf('firm.rec.title')}
          note={copyOf('firm.rec.note')}
          failed={list.state.status === 'error'}
          onRetry={list.reload}
        >
          {list.state.status === 'ready' && items.length === 0 ? (
            <Text testID="rec-empty" color={colors.textSecondary}>
              {copyOf('firm.rec.empty')}
            </Text>
          ) : null}
          {items.map((record) => (
            <TemplateCard
              key={record.id}
              record={record}
              rules={rules}
              manage={manage}
              busy={calls.busy}
              onEdit={setEditing}
              onMove={writes.move}
            />
          ))}
          <CallNoticeLine notice={calls.notice} onReload={list.reload} />
        </Section>
        {manage && editing === null ? (
          <PrimaryButton
            testID="rec-new"
            label={copyOf('firm.rec.new')}
            onPress={() => setEditing('new')}
          />
        ) : null}
        {manage && editing !== null ? (
          <Section
            id="rec-form"
            title={copyOf(editing === 'new' ? 'firm.rec.new' : 'firm.rec.edit')}
          >
            <RecurringTemplateEditor
              key={editing === 'new' ? 'new' : `${editing.id}@${editing.version}`}
              initial={editing === 'new' ? EMPTY_FORM : formOf(editing)}
              rulesFor={rulesFor}
              busy={calls.busy}
              onSave={save}
              onCancel={() => setEditing(null)}
            />
          </Section>
        ) : null}
        {manage ? <GeneratePanel /> : null}
      </ScrollView>
    </FirmFrame>
  );
}
