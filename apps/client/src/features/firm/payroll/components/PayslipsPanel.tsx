import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { LinkButton, Tap, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { printHide } from '../../../../web/print';
import { SimpleTable, type TableRow, useShown } from '../../accounting/components/SimpleTable';
import { plainAmount } from '../../accounting/model/amounts';
import { useIsPhone } from '../../components/AreaTabs';
import { Section } from '../../components/FileParts';
import { LoadGate } from '../../components/FirmParts';
import { usePayrollApi } from '../hooks/usePayroll';
import type { RunWork } from '../model/sections';
import type { PayslipSummary, RunTotals } from '../model/types';
import { Hint, useMoney } from './PayrollParts';
import { PayslipView } from './PayslipView';

const AMOUNTS = ['gross', 'employeeContributions', 'tax', 'net', 'employerCost'] as const;

interface Sheet {
  items: PayslipSummary[];
  totals: RunTotals;
  currency: string;
}

/** Under which contract, that it is a civil contract, and that something in it stops the month. */
function useAbout() {
  const copyOf = useCopy();
  return (slip: PayslipSummary): string =>
    [
      slip.kind === 'civil' ? copyOf('firm.payroll.slip.kind.civil') : (slip.contractNumber ?? ''),
      slip.blocked ? copyOf('firm.payroll.slip.blocked') : '',
    ]
      .filter(Boolean)
      .join(' · ');
}

const amountCells = (from: PayslipSummary | RunTotals, lang: 'bg' | 'en') =>
  Object.fromEntries(AMOUNTS.map((name) => [name, plainAmount(from[name], lang)]));

function SheetTable({
  sheet,
  shown,
  onOpen,
}: Readonly<{ sheet: Sheet; shown: PayslipSummary[]; onOpen: (ref: string) => void }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const about = useAbout();
  const rows: TableRow[] = shown.map((slip) => ({
    key: slip.ref,
    label: copyOf('firm.payroll.slip.open', { name: slip.personName }),
    cells: { name: slip.personName, about: about(slip), ...amountCells(slip, lang) },
    onPress: () => {
      onOpen(slip.ref);
    },
  }));
  rows.push({
    key: 'total',
    strong: true,
    cells: { name: copyOf('firm.payroll.totals'), about: '', ...amountCells(sheet.totals, lang) },
  });
  return (
    <SimpleTable
      testID="payroll-sheet"
      label={copyOf('firm.payroll.section.payslips')}
      columns={[
        { key: 'name', label: copyOf('firm.payroll.person'), width: 220 },
        { key: 'about', label: copyOf('firm.payroll.contract'), width: 160 },
        ...AMOUNTS.map((name) => ({
          key: name,
          label: copyOf(`firm.payroll.totals.${name}`),
          width: 140,
          right: true,
        })),
      ]}
      rows={rows}
    />
  );
}

function SheetCards({
  sheet,
  shown,
  onOpen,
}: Readonly<{ sheet: Sheet; shown: PayslipSummary[]; onOpen: (ref: string) => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const money = useMoney(sheet.currency);
  const about = useAbout();
  return (
    <View testID="payroll-sheet-cards">
      {shown.map((slip) => (
        <Tap
          key={slip.ref}
          testID={`payroll-sheet-${slip.ref}`}
          accessibilityRole="button"
          onPress={() => {
            onOpen(slip.ref);
          }}
          style={{
            paddingVertical: space.md,
            borderTopWidth: stroke.hairline,
            borderColor: colors.border,
          }}
        >
          <Text variant="label" color={colors.brand}>
            {`${[slip.personName, about(slip)].filter(Boolean).join(' · ')} `}
          </Text>
          <Text variant="caption">
            {copyOf('firm.payroll.slip.short', {
              gross: money(slip.gross),
              net: money(slip.net),
            })}
          </Text>
        </Tap>
      ))}
    </View>
  );
}

function SheetView({ sheet, work }: Readonly<{ sheet: Sheet; work: RunWork }>) {
  const copyOf = useCopy();
  const phone = useIsPhone();
  const { revision } = work.place;
  const { shown, more } = useShown(sheet.items, 'payroll-sheet-more');
  const List = phone ? SheetCards : SheetTable;
  return (
    <Section
      id="payroll-payslips"
      title={copyOf('firm.payroll.section.payslips')}
      note={copyOf('firm.payroll.payslips.note', { currency: sheet.currency })}
    >
      {revision ? (
        <Hint testID="payroll-sheet-revision">
          {copyOf('firm.payroll.closes.reading', { n: String(revision) })}
        </Hint>
      ) : null}
      {sheet.items.length === 0 ? (
        <Text>{copyOf('firm.payroll.payslips.empty')}</Text>
      ) : (
        <List
          sheet={sheet}
          shown={shown}
          onOpen={(ref) => {
            work.go({ section: 'payslips', ref, ...(revision ? { revision } : {}) });
          }}
        />
      )}
      {more}
    </Section>
  );
}

/** The sheet of an earlier close, read when it is asked for. */
function OldSheet({ work, revision }: Readonly<{ work: RunWork; revision: number }>) {
  const api = usePayrollApi();
  const { id } = work.view.run;
  const { state, reload } = useLoad(() => api.payslips(id, revision), `${id}:${String(revision)}`);
  return (
    <LoadGate load={state} onRetry={reload}>
      {(sheet) => <SheetView sheet={sheet} work={work} />}
    </LoadGate>
  );
}

/** The payroll sheet and, opened from it, one payslip. */
export function PayslipsPanel({ work }: Readonly<{ work: RunWork }>) {
  const copyOf = useCopy();
  const { view, layout, place, go, stamp } = work;
  const { ref, revision } = place;
  const { id, data } = view.run;
  if (ref) {
    return (
      <View style={{ gap: space.md }}>
        <View {...printHide}>
          <LinkButton
            align="flex-start"
            testID="payroll-slip-back"
            label={copyOf('firm.payroll.slip.back')}
            onPress={() => {
              go({ section: 'payslips', ...(revision ? { revision } : {}) });
            }}
          />
        </View>
        <PayslipView
          runId={id}
          slipRef={ref}
          revision={revision}
          month={data.period}
          layout={layout}
          loadKey={revision ? String(revision) : `now:${String(stamp)}`}
        />
      </View>
    );
  }
  if (revision) return <OldSheet work={work} revision={revision} />;
  const { computed } = data;
  if (!computed) {
    return <Text testID="payroll-payslips-none">{copyOf('firm.payroll.notComputed')}</Text>;
  }
  return (
    <SheetView
      sheet={{ items: view.payslips, totals: computed.totals, currency: computed.currency }}
      work={work}
    />
  );
}
