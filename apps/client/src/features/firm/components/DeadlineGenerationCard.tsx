import type { ConditionalDeadline, RecordEnvelope } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { useFirm } from '../hooks/FirmProvider';
import { useDeadlineGeneration } from '../hooks/useDeadlineGeneration';
import { useDirectory } from '../hooks/useDirectory';
import { itemsOfLoad, useRecords } from '../hooks/useRecordCalls';
import { toggledId } from '../model/clientFile';
import { type Period, conditionLine, entryId } from '../model/conditionalDeadlines';
import { can } from '../model/more';
import { nameIn } from '../model/rows';
import { Caption, MultiChoiceRow, Section } from './FileParts';
import { ChipButton } from './FirmParts';

type Flow = ReturnType<typeof useDeadlineGeneration>;

const periodValue = (period: Period): string => period.period ?? 'once';

/** When the deadline applies: each open condition in words, or that it is optional or comes once. */
function Conditions({
  entry,
  currency,
}: Readonly<{ entry: ConditionalDeadline; currency: string | null }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <View style={{ gap: space.xs }}>
      {entry.conditions.length > 0 ? <Text>{copyOf('firm.cond.when')}</Text> : null}
      {entry.conditions.map((condition) => {
        const line = conditionLine(condition, currency, lang, copyOf);
        return (
          <Text key={`${condition.fact}-${condition.op}-${condition.value}`}>
            {`• ${copyOf(line.key, line.values)}`}
          </Text>
        );
      })}
      {entry.conditions.some((c) => c.perPeriod) ? (
        <Text variant="caption">{copyOf('firm.cond.perPeriod')}</Text>
      ) : null}
      {entry.optional ? <Text>{copyOf('firm.cond.optional')}</Text> : null}
      {entry.once ? <Text>{copyOf('firm.cond.once')}</Text> : null}
    </View>
  );
}

/** One deadline to decide on: why it is open, the periods it would have, and the two answers. */
function EntryRow({
  entry,
  entity,
  flow,
}: Readonly<{ entry: ConditionalDeadline; entity: string; flow: Flow }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const single = entry.periods.length === 1;
  const [chosen, setChosen] = useState<string[]>([]);
  const title = localText(entry.title, lang) || copyOf('firm.cond.untitled');
  const periods = single
    ? entry.periods
    : entry.periods.filter((p) => chosen.includes(periodValue(p)));
  const id = entryId(entry);
  return (
    <View testID={`cond-${id}`} style={{ gap: space.sm }}>
      <Text variant="answer" accessibilityRole="header" aria-level={4}>
        {title}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {entity}
      </Text>
      <Conditions entry={entry} currency={flow.result?.currency ?? null} />
      {single ? (
        <Text>
          {copyOf('firm.pen.due', { date: formatDate(entry.periods[0]?.due ?? '', lang) })}
        </Text>
      ) : (
        <>
          <Caption text={copyOf('firm.cond.pick')} />
          <MultiChoiceRow
            id={`cond-period-${id}`}
            choices={entry.periods.map((p) => ({
              value: periodValue(p),
              label: [p.period, formatDate(p.due, lang)].filter(Boolean).join(' · '),
            }))}
            values={chosen}
            onToggle={(value) => {
              setChosen((current) => toggledId(current, value));
            }}
          />
        </>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <ChipButton
          testID={`cond-add-${id}`}
          label={copyOf('firm.cond.add')}
          accessibilityLabel={`${copyOf('firm.cond.add')}: ${title}, ${entity}`}
          disabled={flow.adding || periods.length === 0}
          onPress={() => {
            flow.add({ entry, periods, title });
          }}
        />
        <ChipButton
          testID={`cond-hide-${id}`}
          label={copyOf('firm.cond.hide')}
          accessibilityLabel={`${copyOf('firm.cond.hide')}: ${title}, ${entity}`}
          disabled={flow.adding || flow.deciding}
          onPress={() => {
            flow.decide({ entry, notApplicable: true });
          }}
        />
      </View>
    </View>
  );
}

/** What the firm said does not apply this year, closed at first; each can be taken back. */
function NotApplicable({ flow, entities }: Readonly<{ flow: Flow; entities: RecordEnvelope[] }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { clientName } = useDirectory();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: space.md }} testID="cond-not-applicable">
      <LinkButton
        align="flex-start"
        testID="cond-show-hidden"
        label={copyOf(open ? 'firm.cond.closeHidden' : 'firm.cond.showHidden', {
          count: String(flow.notApplicable.length),
        })}
        onPress={() => {
          setOpen(!open);
        }}
      />
      {open ? (
        <Text variant="answer" accessibilityRole="header" aria-level={3}>
          {copyOf('firm.cond.hiddenTitle', { year: String(flow.result?.year ?? '') })}
        </Text>
      ) : null}
      {open
        ? flow.notApplicable.map((entry) => {
            const title = localText(entry.title, lang) || copyOf('firm.cond.untitled');
            const whose = `${clientName(entry.clientId)} · ${nameIn(entities, entry.entityId)}`;
            return (
              <View key={entryId(entry)} style={{ gap: space.xs, alignItems: 'flex-start' }}>
                <Text>{title}</Text>
                <Text variant="caption" color={colors.textSecondary}>
                  {whose}
                </Text>
                <ChipButton
                  testID={`cond-back-${entryId(entry)}`}
                  label={copyOf('firm.cond.back')}
                  accessibilityLabel={`${copyOf('firm.cond.back')}: ${title}, ${whose}`}
                  disabled={flow.deciding}
                  onPress={() => {
                    flow.decide({ entry, notApplicable: false });
                  }}
                />
              </View>
            );
          })
        : null}
    </View>
  );
}

function ToDecide({ flow, entities }: Readonly<{ flow: Flow; entities: RecordEnvelope[] }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { clientName } = useDirectory();
  return (
    <View style={{ gap: space.lg }} testID="cond-list">
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.cond.title')}
      </Text>
      <Text color={colors.textSecondary}>
        {copyOf(flow.groups.length === 0 ? 'firm.cond.none' : 'firm.cond.note')}
      </Text>
      {flow.result?.partial?.includes('titles') ? (
        <Text color={colors.warning} testID="cond-untitled">
          {copyOf('firm.cond.noTitles')}
        </Text>
      ) : null}
      {flow.groups.map((group) => (
        <View
          key={group.clientId}
          style={{ gap: space.md }}
          testID={`cond-client-${group.clientId}`}
        >
          <Caption text={clientName(group.clientId)} />
          {group.entries.map((entry) => (
            <EntryRow
              key={entryId(entry)}
              entry={entry}
              entity={nameIn(entities, entry.entityId)}
              flow={flow}
            />
          ))}
        </View>
      ))}
      {flow.addFailed ? (
        <Text color={colors.error} accessibilityRole="alert" testID="cond-add-failed">
          {copyOf('firm.cond.addFailed')}
        </Text>
      ) : null}
      {flow.decideFailed ? (
        <Text color={colors.error} accessibilityRole="alert" testID="cond-decide-failed">
          {copyOf('firm.cond.decideFailed')}
        </Text>
      ) : null}
      {flow.notApplicable.length > 0 ? <NotApplicable flow={flow} entities={entities} /> : null}
    </View>
  );
}

function Generation({ year, onChanged }: Readonly<{ year: number; onChanged: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const flow = useDeadlineGeneration(year, onChanged);
  const entities = itemsOfLoad(useRecords('entities', { limit: 100 }).state);
  const { result } = flow;
  return (
    <Section
      id="deadline-generation"
      title={copyOf('firm.cond.run', { year: String(year) })}
      note={copyOf('firm.cond.runNote')}
    >
      {result ? (
        <SecondaryButton
          testID="cond-run"
          label={copyOf('firm.cond.runAgain')}
          disabled={flow.running}
          onPress={flow.run}
        />
      ) : (
        <PrimaryButton
          testID="cond-run"
          label={copyOf('firm.cond.run', { year: String(year) })}
          loading={flow.running}
          onPress={flow.run}
        />
      )}
      {flow.error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="cond-error">
          {copyOf(flow.error)}
        </Text>
      ) : null}
      {result ? (
        <Text accessibilityRole="alert" testID="cond-result">
          {copyOf('firm.cond.result', {
            created: String(result.created),
            existing: String(result.existing),
          })}
        </Text>
      ) : null}
      {flow.addedCount > 0 ? (
        <Text accessibilityRole="alert" testID="cond-added">
          {copyOf('firm.cond.added', { count: String(flow.addedCount) })}
        </Text>
      ) : null}
      {result ? <ToDecide flow={flow} entities={entities} /> : null}
    </Section>
  );
}

/**
 * On Deadlines and fines (TX15, flag `firm.deadline_generation`), for those who manage the firm: makes the deadlines of
 * the year that surely apply, then lists by client those that depend on something nobody recorded. A person adds one,
 * which makes an ordinary deadline, or says that it does not apply, which is kept for the year.
 */
export function DeadlineGenerationCard(props: Readonly<{ year: number; onChanged: () => void }>) {
  const { me } = useFirm();
  const on = useFlag('firm.deadline_generation');
  return on && can(me, 'firm.manage') ? <Generation key={props.year} {...props} /> : null;
}
