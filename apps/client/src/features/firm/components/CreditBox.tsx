import type { RecordEnvelope } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { Field, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useContentKey, useInvoiceCall } from '../hooks/useInvoiceCall';
import {
  CREDIT_MODES,
  CREDIT_START,
  type CreditForm,
  type CreditMode,
  creditBody,
  creditProblem,
  creditable,
  creditableLines,
  dataOf,
  partyBody,
  partyForm,
} from '../model/invoiceDocs';
import { ChoiceRow, MultiChoiceRow, patchOf } from './FileParts';
import { ChipButton } from './FirmParts';
import { PartyFields } from './PartyFields';
import { RefusalLine } from './RefusalLine';

/** The chosen lines with `id` added (all that is left of it) or taken out. */
function toggledLine(chosen: Record<string, string>, id: string): Record<string, string> {
  return id in chosen
    ? Object.fromEntries(Object.entries(chosen).filter(([key]) => key !== id))
    : { ...chosen, [id]: '' };
}

/** The lines that can still be credited, each chosen or not, with the net to take from it. */
function LineChoices({
  record,
  form,
  onChange,
}: Readonly<{
  record: RecordEnvelope;
  form: CreditForm;
  onChange: (lines: Record<string, string>) => void;
}>) {
  const copyOf = useCopy();
  const lines = creditableLines(dataOf(record));
  return (
    <View style={{ gap: space.sm }}>
      <MultiChoiceRow
        id={`credit-line-${record.id}`}
        choices={lines.map((l) => ({ value: l.id, label: `${l.description} · ${l.left}` }))}
        values={Object.keys(form.lines)}
        onToggle={(id) => {
          onChange(toggledLine(form.lines, id));
        }}
      />
      {lines
        .filter((l) => l.id in form.lines)
        .map((l) => (
          <Field
            key={l.id}
            testID={`credit-net-${l.id}`}
            label={copyOf('firm.bill.creditNet', { line: l.description })}
            hint={copyOf('firm.bill.creditNetHint', { left: l.left })}
            value={form.lines[l.id] ?? ''}
            onChangeText={(net) => {
              onChange({ ...form.lines, [l.id]: net });
            }}
            keyboardType="numbers-and-punctuation"
          />
        ))}
    </View>
  );
}

function CreditNoteForm({
  record,
  onDone,
}: Readonly<{ record: RecordEnvelope; onDone: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const data = dataOf(record);
  const [form, setForm] = useState<CreditForm>(CREDIT_START);
  const [recipient, setRecipient] = useState(() => partyForm({}));
  const [shown, setShown] = useState(false);
  const call = useInvoiceCall(onDone);
  const keyOf = useContentKey();
  const set = patchOf(setForm);
  const problem = shown ? creditProblem(form, data) : null;
  const amountError = problem === 'tooMuch' ? 'firm.bill.creditTooMuch' : 'firm.eng.amountInvalid';
  const amountWrong = problem === 'amount' || problem === 'tooMuch';
  const rest = `${creditable(data)} ${data.total?.currency ?? ''}`;
  return (
    <View style={{ gap: space.sm }} testID={`credit-form-${record.id}`}>
      <Text testID={`creditable-${record.id}`}>{copyOf('firm.bill.creditable', { rest })}</Text>
      <ChoiceRow
        id={`credit-mode-${record.id}`}
        choices={CREDIT_MODES.map((m) => ({
          value: m,
          label: copyOf(`firm.bill.creditMode.${m}`),
        }))}
        value={form.mode}
        onChange={(mode) => {
          set({ mode: mode as CreditMode });
        }}
      />
      {form.mode === 'amount' && (
        <Field
          testID={`credit-amount-${record.id}`}
          label={copyOf('firm.bill.creditAmount')}
          value={form.amount}
          onChangeText={(amount) => {
            set({ amount });
          }}
          keyboardType="decimal-pad"
          {...(amountWrong ? { error: copyOf(amountError) } : {})}
        />
      )}
      {form.mode === 'lines' ? (
        <LineChoices
          record={record}
          form={form}
          onChange={(lines) => {
            set({ lines });
          }}
        />
      ) : null}
      {problem === 'lines' || problem === 'lineAmount' ? (
        <Text color={colors.error} accessibilityRole="alert">
          {copyOf(problem === 'lines' ? 'firm.bill.chooseLines' : 'firm.eng.amountInvalid')}
        </Text>
      ) : null}
      <Field
        testID={`credit-reason-${record.id}`}
        label={copyOf('firm.bill.creditReason')}
        value={form.reason}
        onChangeText={(reason) => {
          set({ reason });
        }}
        {...(problem === 'reason' ? { error: copyOf('firm.bill.creditReasonMissing') } : {})}
      />
      <Field
        testID={`credit-date-${record.id}`}
        label={copyOf('firm.bill.changeDate')}
        hint={copyOf('firm.bill.changeDateHint')}
        value={form.taxEventDate}
        onChangeText={(taxEventDate) => {
          set({ taxEventDate });
        }}
        {...(problem === 'date' ? { error: copyOf('firm.bill.dayInvalid') } : {})}
      />
      {data.recipient ? null : (
        <PartyFields
          id={`credit-party-${record.id}`}
          value={recipient}
          onChange={setRecipient}
          person
        />
      )}
      <DangerAction
        compact
        testID={`credit-save-${record.id}`}
        confirmTestID={`credit-confirm-${record.id}`}
        label={copyOf('firm.bill.creditConfirm')}
        message={copyOf('firm.bill.noteFinal')}
        busy={call.busy}
        onConfirm={() => {
          setShown(true);
          if (creditProblem(form, data)) return;
          // a document issued before the details were kept names no client: the note has to
          const body = {
            ...creditBody(form, data),
            ...(data.recipient ? {} : { recipient: partyBody(recipient) }),
          };
          const key = keyOf([record.id, body]);
          void call.run(() =>
            api.addInvoiceNote(record.id, record.version, { kind: 'credit', body }, key),
          );
        }}
      />
      <RefusalLine
        refusal={call.refusal}
        currency={data.total?.currency ?? ''}
        onReload={onDone}
        testID={`credit-refused-${record.id}`}
      />
    </View>
  );
}

/** A credit note, in full or in part, also once paid; offered while the server lets this member credit. */
export function CreditBox({
  record,
  onDone,
}: Readonly<{ record: RecordEnvelope; onDone: () => void }>) {
  const copyOf = useCopy();
  const [open, setOpen] = useState(false);
  if (!record.actions.some((a) => a.key === 'credit')) return null;
  return (
    <View style={{ gap: space.sm }} testID={`credit-${record.id}`}>
      <View style={{ flexDirection: 'row' }}>
        <ChipButton
          testID={`credit-toggle-${record.id}`}
          label={copyOf('firm.bill.credit')}
          selected={open}
          onPress={() => {
            setOpen((o) => !o);
          }}
        />
      </View>
      {open ? <CreditNoteForm record={record} onDone={onDone} /> : null}
    </View>
  );
}
