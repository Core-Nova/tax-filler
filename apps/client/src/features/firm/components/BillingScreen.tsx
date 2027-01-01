import type { RecordEnvelope } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { formatDate, sofiaDay } from '../../../i18n/dates';
import { invoiceRow } from '../model/billing';
import { titleOf } from '../model/rows';
import {
  type BillingTab,
  INVOICE_FILTERS,
  type InvoiceFilter,
  inFilter,
  invoiceTotals,
  totalText,
} from '../model/tabAreas';
import { invoiceFacts, issuedLate } from '../model/invoiceFacts';
import { ExtraFormView, InvoiceFormView, PaymentBox } from './BillingForms';
import { InvoiceActions } from './InvoiceActions';
import { ChipButton } from './FirmParts';
import { AreaPage } from './AreaTabs';
import { StatementMatchesView } from './StatementMatchesView';
import { BillingSettingsCard } from './BillingSettingsCard';
import { RecordList, type RowInfo } from './RecordSections';

/** The filters as chips, each with its count and the total of its invoices: the totals are the way in to the list. */
function FilterChips({
  all,
  today,
  filter,
  onFilter,
}: {
  all: RecordEnvelope[];
  today: string;
  filter: InvoiceFilter;
  onFilter: (f: InvoiceFilter) => void;
}) {
  const copyOf = useCopy();
  const totals = invoiceTotals(all, today);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {INVOICE_FILTERS.map((f) => {
        const sum = totalText(totals[f]);
        const values = { label: copyOf(`firm.bill.filter.${f}`), count: String(totals[f].count) };
        return (
          <ChipButton
            key={f}
            testID={`inv-filter-${f}`}
            label={
              sum
                ? copyOf('firm.bill.filter.chipTotal', { ...values, total: sum })
                : copyOf('firm.bill.filter.chip', values)
            }
            selected={filter === f}
            onPress={() => onFilter(f)}
          />
        );
      })}
    </View>
  );
}

/** The heading of a numbered document by its kind. */
const HEADS = {
  invoice: 'firm.bill.invoiceNo',
  credit_note: 'firm.bill.creditNote',
  debit_note: 'firm.bill.debitNote',
} as const;

function Invoices({ onOpen }: { onOpen: (type: string, id: string) => void }) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const directory = useDirectory();
  const [filter, setFilter] = useState<InvoiceFilter>('all');
  const today = sofiaDay(new Date());
  const describe = useCallback(
    (record: Parameters<typeof invoiceRow>[0]): RowInfo => {
      const r = invoiceRow(record, today);
      const head = r.number
        ? copyOf(HEADS[r.kind], { number: r.number })
        : copyOf('firm.bill.draft');
      return {
        title: `${head} · ${r.clientId ? directory.clientName(r.clientId) : ''}`,
        lines: [
          [r.statusLabel, r.period ?? '', r.total].filter(Boolean).join(' · '),
          r.dueDate ? copyOf('firm.bill.due', { date: formatDate(r.dueDate, lang) }) : '',
          copyOf('firm.eng.lines', { n: String(r.lines) }),
          ...invoiceFacts(record, copyOf, lang),
        ],
        warn:
          [
            r.overdueDays ? copyOf('firm.bill.overdue', { days: String(r.overdueDays) }) : '',
            issuedLate(record) ? copyOf('firm.bill.issuedLate') : '',
          ]
            .filter(Boolean)
            .join(' ') || undefined,
        severe: true,
      };
    },
    [copyOf, directory, lang, today],
  );
  return (
    <RecordList
      id="invoices"
      title={copyOf('firm.bill.invoices')}
      note={copyOf('firm.bill.invoicesNote')}
      type="invoices"
      params={{ limit: 100 }}
      arrange={(all) => inFilter(all, filter, today)}
      describe={describe}
      onOpen={onOpen}
      hideMoves={['issue', 'credit']}
      empty={copyOf('firm.bill.empty')}
      head={(all) => <FilterChips all={all} today={today} filter={filter} onFilter={setFilter} />}
      rowExtra={(record, ctx) => {
        const row = invoiceRow(record, today);
        return (
          <>
            {row.payable ? <PaymentBox row={row} ctx={ctx} /> : null}
            <InvoiceActions record={record} onDone={ctx.reload} />
          </>
        );
      }}
      form={(ctx) => <InvoiceFormView ctx={ctx} />}
    />
  );
}

function ExtraWork({ onOpen }: { onOpen: (type: string, id: string) => void }) {
  const copyOf = useCopy();
  const directory = useDirectory();
  const describe = useCallback(
    (record: Parameters<typeof titleOf>[0]): RowInfo => {
      const d = record.data as {
        clientId?: string;
        workDate?: string;
        hours?: string;
        amount?: { amount?: string; currency?: string };
      };
      return {
        title: (record.data as { description?: string }).description ?? titleOf(record),
        lines: [
          [
            d.clientId ? directory.clientName(d.clientId) : '',
            d.workDate ?? '',
            d.hours ? copyOf('firm.bill.hoursShort', { hours: d.hours }) : '',
            d.amount?.amount ? `${d.amount.amount} ${d.amount.currency ?? ''}` : '',
            record.status.label ?? record.status.key,
          ]
            .filter(Boolean)
            .join(' · '),
        ],
      };
    },
    [copyOf, directory],
  );
  return (
    <RecordList
      id="extra"
      title={copyOf('firm.bill.extra')}
      note={copyOf('firm.bill.extraNote')}
      type="extra-work"
      describe={describe}
      onOpen={onOpen}
      empty={copyOf('firm.bill.extraEmpty')}
      form={(ctx) => <ExtraFormView ctx={ctx} />}
    />
  );
}

/** One tab of billing, at `/firm/billing/<tab>`: invoices with status totals as filters, unbilled work, bank matches (AF41d), payment rules (AF49). */
export function BillingScreen({
  onOpen,
  tab = 'invoices',
}: {
  onOpen: (type: string, id: string) => void;
  tab?: BillingTab;
}) {
  return (
    <AreaPage area="billing" tab={tab}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        {tab === 'invoices' ? <Invoices onOpen={onOpen} /> : null}
        {tab === 'unbilled' ? <ExtraWork onOpen={onOpen} /> : null}
        {tab === 'matches' ? <StatementMatchesView /> : null}
        {tab === 'rules' ? <BillingSettingsCard /> : null}
      </ScrollView>
    </AreaPage>
  );
}
