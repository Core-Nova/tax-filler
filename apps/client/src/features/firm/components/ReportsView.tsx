import type { FirmScreen } from '@taxfiller/api-types';
import { ScrollView, View } from 'react-native';
import { Card, Field, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import type { ClientName } from '../hooks/useDirectory';
import type { ReportParams } from '../hooks/useReport';
import { formatDate } from '../../../i18n/dates';
import type { MemberName } from '../model/jobReview';
import {
  type Cell,
  type Names,
  REPORTS,
  type ReportName,
  amountsMissing,
  cellsOf,
  reportRows,
  rowsOfOthersHidden,
  totalLines,
  usesClient,
  usesMember,
  usesPeriod,
  validDay,
} from '../model/reports';
import { ChipButton } from './FirmParts';

/** The report picker, the period fields and the client or member filter that the chosen report takes. */
export function ReportControls({
  name,
  params,
  people,
  clients,
  canManage,
  onName,
  onParams,
}: {
  name: ReportName;
  params: ReportParams;
  people: MemberName[];
  clients: ClientName[];
  /** Whether the caller holds `firm.manage`: only then are the colleagues' rows offered (the service refuses them otherwise). */
  canManage: boolean;
  onName: (name: ReportName) => void;
  onParams: (next: ReportParams) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="report-controls">
      <ScrollView horizontal contentContainerStyle={{ gap: space.sm }}>
        {REPORTS.map((key) => (
          <ChipButton
            key={key}
            testID={`report-pick-${key}`}
            label={copyOf(`firm.reports.name.${key}`)}
            selected={key === name}
            onPress={() => onName(key)}
          />
        ))}
      </ScrollView>
      {usesPeriod(name) ? (
        <View style={{ gap: space.sm }}>
          <Field
            testID="report-from"
            label={copyOf('firm.reports.from')}
            value={params.from}
            onChangeText={(from) => onParams({ ...params, from })}
            {...(validDay(params.from) ? {} : { error: copyOf('firm.reports.badDate') })}
          />
          <Field
            testID="report-to"
            label={copyOf('firm.reports.to')}
            value={params.to}
            onChangeText={(to) => onParams({ ...params, to })}
            {...(validDay(params.to) ? {} : { error: copyOf('firm.reports.badDate') })}
          />
        </View>
      ) : null}
      {usesClient(name) ? (
        <View style={{ gap: space.xs }}>
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('firm.reports.client')}
          </Text>
          <ScrollView horizontal contentContainerStyle={{ gap: space.sm }}>
            <ChipButton
              testID="report-client-all"
              label={copyOf('firm.reports.all')}
              selected={params.client === null}
              onPress={() => onParams({ ...params, client: null })}
            />
            {clients.map((c) => (
              <ChipButton
                key={c.id}
                testID={`report-client-${c.id}`}
                label={c.name}
                selected={params.client === c.id}
                onPress={() => onParams({ ...params, client: c.id })}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}
      {usesMember(name) && !rowsOfOthersHidden(name, canManage) ? (
        <View style={{ gap: space.xs }}>
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('firm.reports.member')}
          </Text>
          <ScrollView horizontal contentContainerStyle={{ gap: space.sm }}>
            <ChipButton
              testID="report-member-all"
              label={copyOf('firm.reports.all')}
              selected={params.member === null}
              onPress={() => onParams({ ...params, member: null })}
            />
            {people.map((p) => (
              <ChipButton
                key={p.id}
                testID={`report-member-${p.id}`}
                label={p.name}
                selected={params.member === p.id}
                onPress={() => onParams({ ...params, member: p.id })}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

function valueText(cell: Cell, lang: 'bg' | 'en', copyOf: (key: string) => string): string {
  if (cell.text === undefined) return copyOf('firm.reports.unavailable');
  if (cell.kind === 'enum') {
    const key = `firm.reports.value.${cell.raw}`;
    const text = copyOf(key);
    return text === key ? cell.raw : text;
  }
  return cell.kind === 'date' ? formatDate(cell.text, lang) : cell.text;
}

function ReportRowCard({ index, cells }: { index: number; cells: Cell[] }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  return (
    <Card>
      <View style={{ gap: space.xs }} testID={`report-row-${index}`}>
        {cells.map((cell) => (
          <View
            key={cell.key}
            style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}
          >
            <Text color={colors.textSecondary}>{copyOf(`firm.reports.col.${cell.key}`)}</Text>
            <Text
              testID={`report-cell-${index}-${cell.key}`}
              color={cell.text === undefined ? colors.warning : colors.text}
            >
              {valueText(cell, lang, copyOf)}
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

/** The rows of a report as cards, the totals (money per currency), and a note when the amounts could not be read. */
export function ReportBody({
  name,
  screen,
  names,
}: {
  name: ReportName;
  screen: FirmScreen;
  names: Names;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const rows = reportRows(screen);
  const totals = totalLines(screen);
  return (
    <View style={{ gap: space.md }} testID="report-body">
      {amountsMissing(screen) ? (
        <Text color={colors.warning} testID="report-amounts-missing" accessibilityRole="alert">
          {`⚠ ${copyOf('firm.reports.amountsPartial')}`}
        </Text>
      ) : null}
      {rows.length === 0 ? (
        <Text color={colors.textSecondary} testID="report-empty">
          {copyOf('firm.reports.empty')}
        </Text>
      ) : null}
      {rows.map((row, index) => (
        <ReportRowCard key={index} index={index} cells={cellsOf(name, row, names)} />
      ))}
      {totals.length > 0 ? (
        <Card>
          <View style={{ gap: space.xs }} testID="report-totals">
            <Text variant="answer">{copyOf('firm.reports.totals')}</Text>
            {totals.map((line) => (
              <View
                key={`${line.key}${line.currency ?? ''}`}
                style={{ flexDirection: 'row', justifyContent: 'space-between' }}
              >
                <Text>
                  {copyOf(`firm.reports.total.${line.key}`, { currency: line.currency ?? '' })}
                </Text>
                <Text
                  testID={`report-total-${line.key}${line.currency ? `-${line.currency}` : ''}`}
                >
                  {line.currency ? `${line.value} ${line.currency}` : line.value}
                </Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}
    </View>
  );
}
