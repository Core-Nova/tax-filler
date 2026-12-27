import type { RecordEnvelope } from '@taxfiller/api-types';
import { type ComponentRef, type ReactNode, useRef } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, Tap, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import type { Load } from '../../../api/query/useLoad';
import { formatDate } from '../../../i18n/dates';
import {
  type BoardColumn,
  type BoardFilters,
  type JobStatus,
  automationLine,
  moveTargets,
} from '../model/pipeline';
import { titleOf } from '../model/rows';
import { useDragSource, useDropTarget } from './dragDrop';
import { ChipButton, PartialNote } from './FirmParts';
import type { ClientName } from '../hooks/useDirectory';
import type { MemberName } from '../model/jobReview';
import { StatusChip } from '../../records/components/PanelParts';
import { copyOrUndefined } from '../../../i18n/copy';

const COLUMN_WIDTH = 250;

function JobCard({
  job,
  picked,
  busy,
  onPick,
  onMove,
  onOpen,
}: {
  job: RecordEnvelope;
  picked: boolean;
  busy: boolean;
  onPick: () => void;
  onMove: (to: string) => void;
  onOpen: () => void;
}) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const colors = useColors();
  const ref = useRef<ComponentRef<typeof View>>(null);
  useDragSource(ref, job.id);
  const due = typeof job.data.due === 'string' ? formatDate(job.data.due, lang) : undefined;
  return (
    <View
      ref={ref}
      testID={`job-${job.id}`}
      style={{
        gap: space.sm,
        padding: space.md,
        borderRadius: radius.card,
        borderWidth: 1.5,
        borderColor: picked ? colors.brand : colors.border,
        backgroundColor: picked ? colors.brandTint : colors.surface,
      }}
    >
      <Tap
        testID={`open-${job.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${titleOf(job, lang)}. ${copyOf('firm.pipeline.open')}`}
        onPress={onOpen}
        onLongPress={onPick}
        delayLongPress={350}
      >
        <Text variant="answer">{titleOf(job, lang)}</Text>
        {due ? (
          <Text variant="caption" color={colors.textSecondary}>
            {due}
          </Text>
        ) : null}
      </Tap>
      <StatusChip status={job.status} />
      <View style={{ gap: space.xs }}>
        {moveTargets(job).map((action) => (
          <ChipButton
            key={action.key}
            testID={`move-${job.id}-${action.to}`}
            disabled={busy}
            label={copyOf('firm.pipeline.moveTo', {
              column: copyOf(`firm.pipeline.col.${action.to}`),
            })}
            onPress={() => onMove(action.to ?? action.key)}
          />
        ))}
      </View>
    </View>
  );
}

function Column({
  column,
  picked,
  busy,
  onPick,
  onDrop,
  onMove,
  onOpen,
}: {
  column: BoardColumn;
  picked: RecordEnvelope | null;
  busy: string | null;
  onPick: (job: RecordEnvelope) => void;
  onDrop: (job: string, to: JobStatus) => void;
  onMove: (job: RecordEnvelope, to: string) => void;
  onOpen: (job: RecordEnvelope) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const ref = useRef<ComponentRef<typeof View>>(null);
  useDropTarget(ref, (id) => onDrop(id, column.status));
  const name = copyOf(`firm.pipeline.col.${column.status}`);
  return (
    <View
      ref={ref}
      testID={`column-${column.status}`}
      accessibilityLabel={name}
      style={{
        width: COLUMN_WIDTH,
        gap: space.sm,
        padding: space.sm,
        borderRadius: radius.card,
        backgroundColor: colors.brandTint,
      }}
    >
      <Text variant="label" accessibilityRole="header" aria-level={2}>
        {`${name} · ${column.jobs.length}`}
      </Text>
      {picked && picked.status.key !== column.status ? (
        <ChipButton
          testID={`drop-${column.status}`}
          label={copyOf('firm.pipeline.drop', { column: name })}
          onPress={() => onDrop(picked.id, column.status)}
        />
      ) : null}
      {column.jobs.length === 0 ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.pipeline.empty')}
        </Text>
      ) : null}
      {column.jobs.map((job) => (
        <JobCard
          key={job.id}
          job={job}
          picked={picked?.id === job.id}
          busy={busy !== null}
          onPick={() => onPick(job)}
          onMove={(to) => onMove(job, to)}
          onOpen={() => onOpen(job)}
        />
      ))}
    </View>
  );
}

/** The columns side by side, scrolling sideways; a picked card (press and hold) is dropped with the column's button. */
export function Board({
  columns,
  picked,
  busy,
  onPick,
  onDrop,
  onMove,
  onOpen,
}: {
  columns: BoardColumn[];
  picked: RecordEnvelope | null;
  busy: string | null;
  onPick: (job: RecordEnvelope) => void;
  onDrop: (job: string, to: JobStatus) => void;
  onMove: (job: RecordEnvelope, to: string) => void;
  onOpen: (job: RecordEnvelope) => void;
}) {
  return (
    <ScrollView horizontal testID="board" contentContainerStyle={{ gap: space.md }}>
      {columns.map((column) => (
        <Column
          key={column.status}
          column={column}
          picked={picked}
          busy={busy}
          onPick={onPick}
          onDrop={onDrop}
          onMove={onMove}
          onOpen={onOpen}
        />
      ))}
    </ScrollView>
  );
}

function FilterRow({ label, children }: { label: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="caption" color={colors.textSecondary}>
        {label}
      </Text>
      <ScrollView horizontal contentContainerStyle={{ gap: space.sm }}>
        {children}
      </ScrollView>
    </View>
  );
}

/** Service, assignee and client as chips; "All" clears one. */
export function Filters({
  filters,
  services,
  people,
  clients,
  me,
  onChange,
}: {
  filters: BoardFilters;
  services: string[];
  people: MemberName[];
  clients: ClientName[];
  me: string;
  onChange: (next: BoardFilters) => void;
}) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const all = copyOf('firm.pipeline.filter.all');
  return (
    <View style={{ gap: space.sm }} testID="pipeline-filters">
      <FilterRow label={copyOf('firm.pipeline.filter.service')}>
        <ChipButton
          testID="filter-service-all"
          label={all}
          selected={filters.service === null}
          onPress={() => onChange({ ...filters, service: null })}
        />
        {services.map((key) => (
          <ChipButton
            key={key}
            testID={`filter-service-${key}`}
            label={copyOrUndefined(lang, `firm.pipeline.service.${key}`) ?? key}
            selected={filters.service === key}
            onPress={() => onChange({ ...filters, service: key })}
          />
        ))}
      </FilterRow>
      <FilterRow label={copyOf('firm.pipeline.filter.assignee')}>
        <ChipButton
          testID="filter-assignee-all"
          label={all}
          selected={filters.assignee === null}
          onPress={() => onChange({ ...filters, assignee: null })}
        />
        <ChipButton
          testID="filter-assignee-me"
          label={copyOf('firm.pipeline.filter.me')}
          selected={filters.assignee === 'me'}
          onPress={() => onChange({ ...filters, assignee: 'me' })}
        />
        {people
          .filter((p) => p.id !== me)
          .map((p) => (
            <ChipButton
              key={p.id}
              testID={`filter-assignee-${p.id}`}
              label={p.name}
              selected={filters.assignee === p.id}
              onPress={() => onChange({ ...filters, assignee: p.id })}
            />
          ))}
      </FilterRow>
      <FilterRow label={copyOf('firm.pipeline.filter.client')}>
        <ChipButton
          testID="filter-client-all"
          label={all}
          selected={filters.client === null}
          onPress={() => onChange({ ...filters, client: null })}
        />
        {clients.map((c) => (
          <ChipButton
            key={c.id}
            testID={`filter-client-${c.id}`}
            label={c.name}
            selected={filters.client === c.id}
            onPress={() => onChange({ ...filters, client: c.id })}
          />
        ))}
      </FilterRow>
    </View>
  );
}

/** The automations of work-service as a read-only list (rules are changed on a computer). */
export function AutomationList({
  rules,
  onRetry,
}: {
  rules: Load<{ items: RecordEnvelope[] }>;
  onRetry: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="automations">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.pipeline.automations')}
        </Text>
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.pipeline.automationsNote')}
        </Text>
        {rules.status === 'error' ? <PartialNote name="automations" onRetry={onRetry} /> : null}
        {rules.status === 'ready' && rules.data.items.length === 0 ? (
          <Text>{copyOf('firm.pipeline.automationsEmpty')}</Text>
        ) : null}
        {rules.status === 'ready'
          ? rules.data.items.map((rule) => {
              const line = automationLine(rule);
              return (
                <View key={rule.id} testID={`rule-${rule.id}`} style={{ gap: 2 }}>
                  <Text>{`${line.name} · ${line.statusLabel}`}</Text>
                  <Text variant="caption" color={colors.textSecondary}>
                    {copyOf('firm.pipeline.when', { event: line.event })}
                  </Text>
                  <Text variant="caption" color={colors.textSecondary}>
                    {copyOf('firm.pipeline.then', { command: line.command })}
                  </Text>
                </View>
              );
            })
          : null}
      </View>
    </Card>
  );
}
