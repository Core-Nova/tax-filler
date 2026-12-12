import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../hooks/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { formatDate, isoDay } from '../model/dates';
import { invoiceRow } from '../model/billing';
import { titleOf } from '../model/rows';
import { CreditBox, ExtraFormView, InvoiceFormView, PaymentBox } from './BillingForms';
import { ChipButton, FirmFrame } from './FirmParts';
import { RecordList, type RowInfo } from './RecordSections';

const STATUSES = ['draft', 'issued', 'partial', 'paid', 'overdue', 'credited'];
const TABS = ['invoices', 'extra'] as const;
type Tab = (typeof TABS)[number];

function Invoices({ onOpen }: { onOpen: (type: string, id: string) => void }) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const directory = useDirectory();
  const [status, setStatus] = useState('');
  const today = isoDay(new Date());
  const describe = useCallback(
    (record: Parameters<typeof invoiceRow>[0]): RowInfo => {
      const r = invoiceRow(record, today);
      const head = r.number
        ? copyOf(r.kind === 'credit_note' ? 'firm.bill.creditNote' : 'firm.bill.invoiceNo', {
            number: r.number,
          })
        : copyOf('firm.bill.draft');
      return {
        title: `${head} · ${r.clientId ? directory.clientName(r.clientId) : ''}`,
        lines: [
          [r.statusLabel, r.period ?? '', r.total].filter(Boolean).join(' · '),
          r.dueDate ? copyOf('firm.bill.due', { date: formatDate(r.dueDate, lang) }) : '',
          copyOf('firm.eng.lines', { n: String(r.lines) }),
        ],
        warn: r.overdueDays
          ? copyOf('firm.bill.overdue', { days: String(r.overdueDays) })
          : undefined,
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
      params={{ limit: 100, ...(status ? { status } : {}) }}
      paramsKey={status}
      describe={describe}
      onOpen={onOpen}
      hideMoves={['credit']}
      empty={copyOf('firm.bill.empty')}
      head={
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <ChipButton
            testID="inv-status-all"
            label={copyOf('firm.pipeline.filter.all')}
            selected={status === ''}
            onPress={() => setStatus('')}
          />
          {STATUSES.map((s) => (
            <ChipButton
              key={s}
              testID={`inv-status-${s}`}
              label={copyOf(`firm.bill.status.${s}`)}
              selected={status === s}
              onPress={() => setStatus(s)}
            />
          ))}
        </View>
      }
      rowExtra={(record, ctx) => {
        const row = invoiceRow(record, today);
        return (
          <>
            {row.payable ? <PaymentBox row={row} ctx={ctx} /> : null}
            <CreditBox record={record} ctx={ctx} />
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

/** The firm's invoices with lines, issue, credit, payments and reminders, and extra work to bill (AF23). */
export function BillingScreen({ onOpen }: { onOpen: (type: string, id: string) => void }) {
  const copyOf = useCopy();
  const [tab, setTab] = useState<Tab>('invoices');
  return (
    <FirmFrame title={copyOf('firm.bill.title')}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {TABS.map((t) => (
          <ChipButton
            key={t}
            testID={`bill-tab-${t}`}
            label={copyOf(`firm.bill.tab.${t}`)}
            selected={tab === t}
            onPress={() => setTab(t)}
          />
        ))}
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        {tab === 'invoices' ? <Invoices onOpen={onOpen} /> : <ExtraWork onOpen={onOpen} />}
      </ScrollView>
    </FirmFrame>
  );
}
