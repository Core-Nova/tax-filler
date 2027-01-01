import { useMemo } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { Text } from '../../../../components/ui';
import { sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import {
  type CompanyMonth,
  CompanyMonths,
  MonthSwitch,
} from '../../accounting/components/FirmMonth';
import { DueText } from '../../accounting/components/Parts';
import { isLate, monthLabel } from '../../accounting/model/months';
import { FirmFrame, LoadGate } from '../../components/FirmParts';
import { clientTabHref } from '../../model/clientTabs';
import { ApprovalSetting } from '../../vat/components/ApprovalSetting';
import { usePayrollApi } from '../hooks/usePayroll';
import type { DueDate, FirmMonth, FirmMonthRow } from '../model/types';
import { PayrollGate } from './PayrollParts';

export const runHref = (id: string) => `/firm/payroll/${encodeURIComponent(id)}`;

/** One company; the errors of its month show as a word, never as a number or an amount. */
const companyOf = (row: FirmMonthRow, words: { noName: string; blocked: string }) => ({
  entityId: row.entityId,
  clientId: row.clientId,
  name: row.entityName ?? words.noName,
  detail: row.blocked ? words.blocked : '',
  status: row.status,
  href: row.runId ? runHref(row.runId) : clientTabHref(row.clientId, 'accounting', row.entityId),
});

/** The last days of the month, each with what is due; the first one counts for "late". */
export function DueList({ due, filed }: Readonly<{ due: DueDate[]; filed: boolean }>) {
  const { lang } = useI18n();
  const today = sofiaDay(new Date());
  return (
    <View style={{ gap: space.xs }} testID="payroll-due-list">
      {due.map((d) => (
        <View key={d.rule} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <Text variant="label">{`${d.title[lang]}.`}</Text>
          <DueText
            due={d}
            late={isLate(d, filed ? 'filed' : null, today)}
            testID={`payroll-due-${d.rule}`}
          />
        </View>
      ))}
    </View>
  );
}

function CompanyList({ month }: Readonly<{ month: FirmMonth }>) {
  const copyOf = useCopy();
  const rows = useMemo((): CompanyMonth[] => {
    const words = {
      noName: copyOf('firm.vat.firm.noName'),
      blocked: copyOf('firm.payroll.firm.blocked'),
    };
    return month.items.map((row) => companyOf(row, words));
  }, [month, copyOf]);
  return (
    <CompanyMonths
      scope="payroll"
      rows={rows}
      truncated={month.truncated}
      footer={<ApprovalSetting />}
    />
  );
}

function FirmMonthPage({
  month,
  onMonth,
}: Readonly<{ month: string; onMonth: (month: string) => void }>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.firmMonth(month), `${lang}:${month}`);
  const allFiled =
    state.status === 'ready' && state.data.items.every((r) => r.status?.key === 'filed');
  return (
    <FirmFrame
      title={copyOf('firm.payroll.month.title', { month: monthLabel(month) })}
      header={
        <View style={{ gap: space.sm }}>
          <MonthSwitch scope="payroll" month={month} onMonth={onMonth} />
          {state.status === 'ready' ? <DueList due={state.data.due} filed={allFiled} /> : null}
        </View>
      }
    >
      <LoadGate load={state} onRetry={reload}>
        {(data) => <CompanyList month={data} />}
      </LoadGate>
    </FirmFrame>
  );
}

/** `/firm/payroll`: one payroll month across the client employers of the firm, with the state of each. */
export function PayrollFirmScreen(
  props: Readonly<{ month: string; onMonth: (month: string) => void }>,
) {
  return (
    <PayrollGate>
      <FirmMonthPage {...props} />
    </PayrollGate>
  );
}
