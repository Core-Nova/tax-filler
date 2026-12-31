import { FlatList, View } from 'react-native';
import { Card, PrimaryButton, Tap, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { StatusChip } from '../../records/components/PanelParts';
import { useCopy } from '../../../i18n/useCopy';
import { type InvoiceRow, invoiceRow } from '../model/invoices';
import type { RecordEnvelope } from '../model/types';

/** The heading of a document by its kind. */
const HEADS = {
  invoice: 'portal.invoices.number',
  credit_note: 'portal.invoices.creditNote',
  debit_note: 'portal.invoices.debitNote',
} as const;

function RowBody({ row }: { row: InvoiceRow }) {
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="answer">{copyOf(HEADS[row.kind], { number: row.number })}</Text>
      {row.reference ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('portal.invoices.toInvoice', { ...row.reference })}
        </Text>
      ) : null}
      {row.total ? <Text variant="amountLarge">{row.total}</Text> : null}
      {row.credited ? (
        <Text variant="caption">
          {copyOf('portal.invoices.credited', { amount: row.credited })}
        </Text>
      ) : null}
      {row.open ? (
        <Text variant="answer">{copyOf('portal.invoices.open', { amount: row.open })}</Text>
      ) : null}
      {row.formerTotal ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('portal.invoices.formerTotal', { amount: row.formerTotal })}
        </Text>
      ) : null}
      {row.due ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('portal.todo.due', { date: row.due })}
        </Text>
      ) : null}
      <StatusChip status={{ key: row.statusLabel, label: row.statusLabel, tone: row.tone }} />
    </View>
  );
}

/** The invoices as cards; a tap opens one. */
export function InvoicesView({
  items,
  onOpen,
}: {
  items: RecordEnvelope[];
  onOpen: (id: string) => void;
}) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <FlatList
      testID="invoices-list"
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      data={items}
      keyExtractor={(record) => record.id}
      ListEmptyComponent={<Text testID="invoices-empty">{copyOf('portal.invoices.empty')}</Text>}
      renderItem={({ item }) => {
        const row = invoiceRow(item, lang);
        return (
          <Card>
            <Tap
              testID={`invoice-${row.id}`}
              accessibilityRole="button"
              accessibilityLabel={copyOf(HEADS[row.kind], { number: row.number })}
              onPress={() => onOpen(row.id)}
            >
              <RowBody row={row} />
            </Tap>
          </Card>
        );
      }}
    />
  );
}

/** One invoice: its lines and total, and Pay when something is left to pay. */
export function InvoiceDetailView({
  record,
  paying,
  failed,
  onPay,
}: {
  record: RecordEnvelope;
  paying: boolean;
  failed: boolean;
  onPay: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const row = invoiceRow(record, lang);
  return (
    <View style={{ gap: space.md }} testID="invoice-detail">
      <Card>
        <RowBody row={row} />
        {row.lines.map((line, i) => (
          <Text key={`${i}-${line.text}`}>{line.text}</Text>
        ))}
      </Card>
      {failed ? (
        <Text testID="pay-failed" color={colors.error} accessibilityRole="alert">
          {copyOf('portal.invoices.payFailed')}
        </Text>
      ) : null}
      {row.payable ? (
        <PrimaryButton
          testID="pay"
          label={copyOf('portal.invoices.pay')}
          onPress={onPay}
          disabled={paying}
        />
      ) : null}
    </View>
  );
}
