import type { RecordEnvelope } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { Field, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useBillingSettings } from '../hooks/useBillingSettings';
import { useContentKey, useInvoiceCall } from '../hooks/useInvoiceCall';
import { type LineForm, lineBody, linesGross } from '../model/billing';
import { toCents } from '../../../i18n/cents';
import { NOTABLE_STATUSES, dataOf, isDay, partyBody, partyForm } from '../model/invoiceDocs';
import { ChipButton } from './FirmParts';
import { LineEditor } from './LineEditor';
import { PartyFields } from './PartyFields';
import { RefusalLine } from './RefusalLine';

/** What keeps a debit note from being sent. */
function debitProblem(reason: string, gross: string, date: string) {
  if (reason.trim() === '') return 'reason';
  if (toCents(gross) <= 0n) return 'lines';
  return date !== '' && !isDay(date) ? 'date' : null;
}

function DebitNoteForm({
  record,
  onDone,
}: Readonly<{ record: RecordEnvelope; onDone: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const { settings } = useBillingSettings();
  const data = dataOf(record);
  const [lines, setLines] = useState<LineForm[]>([]);
  const [reason, setReason] = useState('');
  const [date, setDate] = useState('');
  const [recipient, setRecipient] = useState(() => partyForm({}));
  const [shown, setShown] = useState(false);
  const call = useInvoiceCall(onDone);
  const keyOf = useContentKey();
  const gross = linesGross(lines);
  const problem = debitProblem(reason, gross, date);
  return (
    <View style={{ gap: space.sm }} testID={`debit-form-${record.id}`}>
      {lines.map((l, i) => (
        <Text key={i} variant="caption" testID={`debit-line-${record.id}-${String(i)}`}>
          {`${l.description} · ${l.quantity} × ${l.unitPrice} · ${l.vatRate}%`}
        </Text>
      ))}
      <LineEditor
        id={`debit-${record.id}`}
        vatRegistered={settings?.vatRegistered}
        currency={data.total?.currency ?? ''}
        onAdd={(line) => {
          setLines((all) => [...all, line]);
        }}
      />
      {shown && problem === 'lines' ? (
        <Text color={colors.error} accessibilityRole="alert">
          {copyOf('firm.bill.debitLinesMissing')}
        </Text>
      ) : null}
      <Text testID={`debit-total-${record.id}`}>
        {copyOf('firm.bill.debitTotal', { total: `${gross} ${data.total?.currency ?? ''}` })}
      </Text>
      <Field
        testID={`debit-reason-${record.id}`}
        label={copyOf('firm.bill.creditReason')}
        value={reason}
        onChangeText={setReason}
        {...(shown && problem === 'reason'
          ? { error: copyOf('firm.bill.creditReasonMissing') }
          : {})}
      />
      <Field
        testID={`debit-date-${record.id}`}
        label={copyOf('firm.bill.changeDate')}
        hint={copyOf('firm.bill.changeDateHint')}
        value={date}
        onChangeText={setDate}
        {...(shown && problem === 'date' ? { error: copyOf('firm.bill.dayInvalid') } : {})}
      />
      {data.recipient ? null : (
        <PartyFields
          id={`debit-party-${record.id}`}
          value={recipient}
          onChange={setRecipient}
          person
        />
      )}
      <DangerAction
        compact
        testID={`debit-save-${record.id}`}
        confirmTestID={`debit-confirm-${record.id}`}
        label={copyOf('firm.bill.debitConfirm')}
        message={copyOf('firm.bill.noteFinal')}
        busy={call.busy}
        onConfirm={() => {
          setShown(true);
          if (problem) return;
          const body = {
            reason: reason.trim().slice(0, 500),
            lines: lines.map(lineBody),
            ...(date ? { taxEventDate: date } : {}),
            ...(data.recipient ? {} : { recipient: partyBody(recipient) }),
          };
          const key = keyOf([record.id, body]);
          void call.run(() =>
            api.addInvoiceNote(record.id, record.version, { kind: 'debit', body }, key),
          );
        }}
      />
      <RefusalLine
        refusal={call.refusal}
        currency={data.total?.currency ?? ''}
        onReload={onDone}
        testID={`debit-refused-${record.id}`}
      />
    </View>
  );
}

/** A debit note for an increase of an issued invoice, for members who may issue. */
export function DebitBox({
  record,
  onDone,
}: Readonly<{ record: RecordEnvelope; onDone: () => void }>) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const [open, setOpen] = useState(false);
  const kind = dataOf(record).kind ?? 'invoice';
  const allowed = me.permissions?.includes('invoice.issue') ?? false;
  if (!allowed || kind !== 'invoice' || !NOTABLE_STATUSES.has(record.status.key)) return null;
  return (
    <View style={{ gap: space.sm }} testID={`debit-${record.id}`}>
      <View style={{ flexDirection: 'row' }}>
        <ChipButton
          testID={`debit-toggle-${record.id}`}
          label={copyOf('firm.bill.debit')}
          selected={open}
          onPress={() => {
            setOpen((o) => !o);
          }}
        />
      </View>
      {open ? <DebitNoteForm record={record} onDone={onDone} /> : null}
    </View>
  );
}
