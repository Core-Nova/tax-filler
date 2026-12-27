import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import {
  SimpleTable,
  type TableColumn,
  type TableRow,
  useShown,
} from '../../accounting/components/SimpleTable';
import { plainAmount } from '../../accounting/model/amounts';
import { monthLabel } from '../../accounting/model/months';
import { useIsPhone } from '../../components/AreaTabs';
import { Section } from '../../components/FileParts';
import { LoadGate } from '../../components/FirmParts';
import { usePayrollApi } from '../hooks/usePayroll';
import { difference, largeChanges, signed, stateOf } from '../model/comparison';
import type { RunWork } from '../model/sections';
import type { ComparedRow, Comparison } from '../model/types';
import { Hint, useMoney } from './PayrollParts';

const AMOUNTS = ['gross', 'net', 'employerCost'] as const;

interface ListProps {
  rows: ComparedRow[];
  large: Set<string>;
  data: Comparison;
}

/** That a person is new, has left, or that the engine calls the change of the gross a large one. */
function useNote(large: Set<string>) {
  const copyOf = useCopy();
  return (row: ComparedRow): string => {
    const state = stateOf(row);
    if (state !== 'both') return copyOf(`firm.payroll.compare.${state}`);
    return large.has(row.ref) ? copyOf('firm.payroll.compare.large') : '';
  };
}

/** What changed, exact and with its sign, written for the language. */
function changed(now: string, before: string, lang: 'bg' | 'en'): string {
  const change = difference(now, before) || '0.00';
  return signed(change, plainAmount(change, lang));
}

const changeOf = (row: ComparedRow, name: (typeof AMOUNTS)[number], lang: 'bg' | 'en'): string =>
  changed(row.now?.[name] ?? '0.00', row.before?.[name] ?? '0.00', lang);

const amount = (key: string, label: string): TableColumn => ({
  key,
  label,
  width: 140,
  right: true,
});

function CompareTable({ rows, large, data }: Readonly<ListProps>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const noteOf = useNote(large);
  const table: TableRow[] = rows.map((row) => ({
    key: row.ref,
    strong: large.has(row.ref),
    cells: {
      name: row.personName,
      before: plainAmount(row.before?.gross, lang),
      now: plainAmount(row.now?.gross, lang),
      ...Object.fromEntries(AMOUNTS.map((a) => [a, changeOf(row, a, lang)])),
      note: noteOf(row),
    },
  }));
  return (
    <SimpleTable
      testID="payroll-compare-table"
      label={copyOf('firm.payroll.section.compare')}
      columns={[
        { key: 'name', label: copyOf('firm.payroll.person'), width: 200 },
        amount(
          'before',
          copyOf('firm.payroll.compare.gross', { month: monthLabel(data.before?.period ?? '') }),
        ),
        amount('now', copyOf('firm.payroll.compare.gross', { month: monthLabel(data.now.period) })),
        ...AMOUNTS.map((a) => amount(a, copyOf(`firm.payroll.compare.change.${a}`))),
        { key: 'note', label: copyOf('firm.payroll.compare.note'), width: 200 },
      ]}
      rows={table}
    />
  );
}

function CompareCards({ rows, large, data }: Readonly<ListProps>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const money = useMoney(data.now.currency);
  const noteOf = useNote(large);
  return rows.map((row) => {
    const note = noteOf(row);
    return (
      <View
        key={row.ref}
        testID={`payroll-compare-${row.ref}`}
        style={{
          gap: space.xs,
          paddingVertical: space.sm,
          borderTopWidth: stroke.hairline,
          borderColor: colors.border,
        }}
      >
        <Text variant="label">{row.personName}</Text>
        <Text variant="caption">
          {copyOf('firm.payroll.compare.line', {
            before: row.before ? money(row.before.gross) : '–',
            now: row.now ? money(row.now.gross) : '–',
            change: changeOf(row, 'gross', lang),
          })}
        </Text>
        {note ? (
          <Text variant="label" color={large.has(row.ref) ? colors.warning : colors.textSecondary}>
            {note}
          </Text>
        ) : null}
      </View>
    );
  });
}

/** The rows to look at come first: a large change, then who is new or has left. */
function rank(row: ComparedRow, large: Set<string>): number {
  if (large.has(row.ref)) return 0;
  return stateOf(row) === 'both' ? 2 : 1;
}

function Compared({ data, work }: Readonly<{ data: Comparison; work: RunWork }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const phone = useIsPhone();
  const large = largeChanges(work.view.findings);
  const rows = [...data.rows].sort((a, b) => rank(a, large) - rank(b, large));
  const { shown, more } = useShown(rows, 'payroll-compare-more');
  const { before } = data;
  if (!before) {
    return <Text testID="payroll-compare-none">{copyOf('firm.payroll.compare.none')}</Text>;
  }
  const List = phone ? CompareCards : CompareTable;
  return (
    <View style={{ gap: space.md }}>
      <Text variant="label" testID="payroll-compare-totals">
        {copyOf('firm.payroll.compare.totals', {
          month: monthLabel(before.period),
          gross: changed(data.now.totals.gross, before.totals.gross, lang),
          cost: changed(data.now.totals.employerCost, before.totals.employerCost, lang),
        })}
      </Text>
      <List rows={shown} large={large} data={data} />
      {more}
      <Hint>{copyOf('firm.payroll.compare.civil')}</Hint>
    </View>
  );
}

/** The month beside the one before it, contract by contract. Which change is a large one is the engine's word. */
export function ComparePanel({ work }: Readonly<{ work: RunWork }>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const { run } = work.view;
  if (!run.data.computed) {
    return <Text testID="payroll-compare-not">{copyOf('firm.payroll.notComputed')}</Text>;
  }
  return (
    <Section id="payroll-compare" title={copyOf('firm.payroll.section.compare')}>
      <CompareLoad load={() => api.comparison(run.id)} work={work} />
    </Section>
  );
}

function CompareLoad({ load, work }: Readonly<{ load: () => Promise<Comparison>; work: RunWork }>) {
  const { state, reload } = useLoad(load, `${work.view.run.id}:${String(work.stamp)}`);
  return (
    <LoadGate load={state} onRetry={reload}>
      {(data) => <Compared data={data} work={work} />}
    </LoadGate>
  );
}
