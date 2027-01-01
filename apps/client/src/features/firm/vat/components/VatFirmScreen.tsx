import { useMemo } from 'react';
import { useLoad } from '../../../../api/query/useLoad';
import { sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import {
  type CompanyMonth,
  CompanyMonths,
  MonthSwitch,
} from '../../accounting/components/FirmMonth';
import { DueText } from '../../accounting/components/Parts';
import { isLate, monthLabel } from '../../accounting/model/months';
import { FirmFrame, LoadGate } from '../../components/FirmParts';
import { clientTabHref } from '../../model/clientTabs';
import { useAccountingApi } from '../hooks/useAccountingApi';
import type { VatFirmMonth, VatFirmMonthRow } from '../model/types';
import { AccountingGate } from './AccountingGate';
import { ApprovalSetting } from './ApprovalSetting';
import { monthHref } from './VatMonthsCard';

const companyOf = (row: VatFirmMonthRow, noName: string): CompanyMonth => ({
  entityId: row.entityId,
  clientId: row.clientId,
  name: row.entityName ?? row.vatNumber ?? noName,
  detail: row.vatNumber ?? '',
  status: row.status,
  href: row.periodId
    ? monthHref(row.periodId)
    : clientTabHref(row.clientId, 'accounting', row.entityId),
});

function CompanyList({ month }: Readonly<{ month: VatFirmMonth }>) {
  const copyOf = useCopy();
  const rows = useMemo(
    () => month.items.map((row) => companyOf(row, copyOf('firm.vat.firm.noName'))),
    [month, copyOf],
  );
  return (
    <CompanyMonths
      scope="vat"
      rows={rows}
      truncated={month.truncated}
      footer={<ApprovalSetting />}
    />
  );
}

function FirmMonth({
  month,
  onMonth,
}: Readonly<{ month: string; onMonth: (month: string) => void }>) {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.firmMonth(month), `${lang}:${month}`);
  const allFiled =
    state.status === 'ready' && state.data.items.every((r) => r.status?.key === 'filed');
  const due = state.status === 'ready' ? state.data.due : null;
  return (
    <FirmFrame
      title={copyOf('firm.vat.month.title', { month: monthLabel(month) })}
      header={
        <MonthSwitch scope="vat" month={month} onMonth={onMonth}>
          {state.status === 'ready' ? (
            <DueText
              due={due}
              late={isLate(due, allFiled ? 'filed' : null, sofiaDay(new Date()))}
            />
          ) : null}
        </MonthSwitch>
      }
    >
      <LoadGate load={state} onRetry={reload}>
        {(data) => <CompanyList month={data} />}
      </LoadGate>
    </FirmFrame>
  );
}

/** `/firm/vat`: one VAT month across the clients of the firm, with the state of every company registered in it. */
export function VatFirmScreen(
  props: Readonly<{ month: string; onMonth: (month: string) => void }>,
) {
  return (
    <AccountingGate>
      <FirmMonth {...props} />
    </AccountingGate>
  );
}
