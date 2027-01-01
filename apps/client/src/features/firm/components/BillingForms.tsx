import { useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useBillingSettings } from '../hooks/useBillingSettings';
import { useDirectory } from '../hooks/useDirectory';
import { formatDateTime, sofiaDay } from '../../../i18n/dates';
import {
  type ExtraForm,
  type InvoiceForm,
  type InvoiceRow,
  PAYMENT_METHODS,
  extraBody,
  extraProblem,
  invoiceBody,
  invoiceProblem,
  linesTotal,
  paymentBody,
  paymentProblem,
  reminderRefusal,
  type ReminderRefusal,
} from '../model/billing';
import { Caption, ChoiceRow, patchOf } from './FileParts';
import { ChipButton } from './FirmParts';
import { LineEditor } from './LineEditor';
import type { ListContext } from './RecordSections';

/**
 * Asks for a reminder. A refusal for the rate limit is not a failure of the call: it is kept as a line near the invoice
 * (until the screen is left; no countdown) and the call ends normally, so no generic notice appears. Any other error
 * goes on to the screen's notice.
 */
async function remind(
  api: { remindInvoice(id: string): Promise<void> },
  id: string,
  setRefusal: (refusal: ReminderRefusal | null) => void,
): Promise<void> {
  try {
    await api.remindInvoice(id);
    setRefusal(null);
  } catch (e) {
    const refusal = reminderRefusal(e);
    if (!refusal) throw e;
    setRefusal(refusal);
  }
}

/** Records a payment received outside the portal and asks the client to pay (issued, part paid and overdue invoices). */
export function PaymentBox({ row, ctx }: { row: InvoiceRow; ctx: ListContext }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const { lang } = useI18n();
  const [refusal, setRefusal] = useState<ReminderRefusal | null>(null);
  const today = sofiaDay(new Date());
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    amount: row.open ?? '',
    paidOn: today,
    method: 'bank_transfer' as (typeof PAYMENT_METHODS)[number],
    reference: '',
  });
  const [shown, setShown] = useState(false);
  const problem = shown ? paymentProblem(form, row.open, today) : null;
  const set = patchOf(setForm);
  return (
    <View style={{ gap: space.sm }} testID={`pay-${row.id}`}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <ChipButton
          testID={`pay-toggle-${row.id}`}
          label={copyOf('firm.bill.recordPayment')}
          selected={open}
          onPress={() => setOpen((o) => !o)}
        />
        <ChipButton
          testID={`remind-${row.id}`}
          label={copyOf('firm.bill.remind')}
          disabled={ctx.busy}
          onPress={() => void ctx.calls.run(() => remind(api, row.id, setRefusal))}
        />
      </View>
      {refusal ? (
        <Text variant="caption" color={colors.textSecondary} testID={`remind-limited-${row.id}`}>
          {copyOf(refusal.key, { at: refusal.at ? formatDateTime(refusal.at, lang) : '' })}
        </Text>
      ) : null}
      {open ? (
        <View style={{ gap: space.sm }}>
          <Field
            testID={`pay-amount-${row.id}`}
            label={copyOf('firm.bill.amount')}
            hint={copyOf('firm.bill.openHint', { open: row.open ?? '' })}
            value={form.amount}
            onChangeText={(amount) => set({ amount })}
            keyboardType="decimal-pad"
            {...(problem === 'amount' ? { error: copyOf('firm.eng.amountInvalid') } : {})}
            {...(problem === 'overpayment' ? { error: copyOf('firm.bill.overpayment') } : {})}
          />
          <Field
            testID={`pay-date-${row.id}`}
            label={copyOf('firm.bill.paidOn')}
            value={form.paidOn}
            onChangeText={(paidOn) => set({ paidOn })}
            {...(problem === 'date' ? { error: copyOf('firm.bill.dateInvalid') } : {})}
          />
          <ChoiceRow
            id={`pay-method-${row.id}`}
            choices={PAYMENT_METHODS.map((m) => ({
              value: m,
              label: copyOf(`firm.bill.method.${m}`),
            }))}
            value={form.method}
            onChange={(m) => set({ method: m as typeof form.method })}
          />
          <Field
            testID={`pay-ref-${row.id}`}
            label={copyOf('firm.bill.reference')}
            hint={copyOf('firm.bill.referenceHint')}
            value={form.reference}
            onChangeText={(reference) => set({ reference })}
          />
          <PrimaryButton
            testID={`pay-save-${row.id}`}
            label={copyOf('firm.bill.savePayment')}
            loading={ctx.busy}
            onPress={() => {
              setShown(true);
              if (paymentProblem(form, row.open, today)) return;
              void ctx.calls
                .run(() => api.recordPayment(row.id, row.version, paymentBody(form)))
                .then((ok) => ok && setOpen(false));
            }}
          />
        </View>
      ) : null}
      <Text variant="caption" color={colors.textSecondary}>
        {row.paid ? copyOf('firm.bill.paidSoFar', { paid: row.paid }) : ''}
      </Text>
    </View>
  );
}

const DRAFT_START: InvoiceForm = { clientId: '', period: '', lines: [] };

/** A new draft invoice: client, month and lines; the total is shown as lines are added (net, VAT is the service's). */
export function InvoiceFormView({ ctx }: { ctx: ListContext }) {
  const copyOf = useCopy();
  const directory = useDirectory();
  const { settings } = useBillingSettings();
  const [form, setForm] = useState<InvoiceForm>({
    ...DRAFT_START,
    period: sofiaDay(new Date()).slice(0, 7),
  });
  const [shown, setShown] = useState(false);
  const problem = shown ? invoiceProblem(form) : null;
  return (
    <View style={{ gap: space.sm }} testID="invoice-form">
      <Caption text={copyOf('firm.bill.newInvoice')} />
      <ChoiceRow
        id="inv-client"
        choices={directory.clients.map((c) => ({ value: c.id, label: c.name }))}
        value={form.clientId}
        onChange={(clientId) => setForm((f) => ({ ...f, clientId }))}
      />
      {problem === 'client' ? (
        <Text testID="inv-client-error">{copyOf('firm.bill.clientMissing')}</Text>
      ) : null}
      <Field
        testID="inv-period"
        label={copyOf('firm.bill.period')}
        hint={copyOf('firm.bill.periodHint')}
        value={form.period}
        onChangeText={(period) => setForm((f) => ({ ...f, period }))}
        {...(problem === 'period' ? { error: copyOf('firm.bill.periodInvalid') } : {})}
      />
      {form.lines.map((l, i) => (
        <Text key={i} testID={`inv-line-${i}`} variant="caption">
          {`${l.description} · ${l.quantity} × ${l.unitPrice} · ${l.vatRate}%`}
        </Text>
      ))}
      <LineEditor
        id="line"
        vatRegistered={settings?.vatRegistered}
        onAdd={(line) => setForm((f) => ({ ...f, lines: [...f.lines, line] }))}
      />
      {problem === 'lines' ? (
        <Text testID="inv-lines-error">{copyOf('firm.bill.linesMissing')}</Text>
      ) : null}
      <Text testID="inv-net">{copyOf('firm.bill.net', { total: linesTotal(form.lines) })}</Text>
      <PrimaryButton
        testID="inv-create"
        label={copyOf('firm.bill.createDraft')}
        loading={ctx.busy}
        onPress={() => {
          setShown(true);
          if (invoiceProblem(form)) return;
          void ctx.writes.create(invoiceBody(form)).then((ok) => {
            if (ok) setForm({ ...DRAFT_START, period: form.period });
          });
        }}
      />
    </View>
  );
}

/** Extra work outside the fee: described, dated, with hours and an amount; the currency follows the year. */
export function ExtraFormView({ ctx }: { ctx: ListContext }) {
  const copyOf = useCopy();
  const directory = useDirectory();
  const start: ExtraForm = {
    clientId: '',
    description: '',
    workDate: sofiaDay(new Date()),
    hours: '',
    amount: '',
  };
  const [form, setForm] = useState<ExtraForm>(start);
  const [shown, setShown] = useState(false);
  const problem = shown ? extraProblem(form) : null;
  const set = patchOf(setForm);
  return (
    <View style={{ gap: space.sm }} testID="extra-form">
      <Caption text={copyOf('firm.bill.newExtra')} />
      <ChoiceRow
        id="extra-client"
        choices={directory.clients.map((c) => ({ value: c.id, label: c.name }))}
        value={form.clientId}
        onChange={(clientId) => set({ clientId })}
      />
      {problem === 'client' ? (
        <Text testID="extra-client-error">{copyOf('firm.bill.clientMissing')}</Text>
      ) : null}
      <Field
        testID="extra-description"
        label={copyOf('firm.bill.lineDescription')}
        value={form.description}
        onChangeText={(description) => set({ description })}
        {...(problem === 'description'
          ? { error: copyOf('firm.bill.lineDescriptionMissing') }
          : {})}
      />
      <Field
        testID="extra-date"
        label={copyOf('firm.bill.workDate')}
        value={form.workDate}
        onChangeText={(workDate) => set({ workDate })}
        {...(problem === 'date' ? { error: copyOf('firm.bill.dateInvalid') } : {})}
      />
      <Field
        testID="extra-hours"
        label={copyOf('firm.bill.hours')}
        value={form.hours}
        onChangeText={(hours) => set({ hours })}
        keyboardType="decimal-pad"
        {...(problem === 'hours' ? { error: copyOf('firm.bill.hoursInvalid') } : {})}
      />
      <Field
        testID="extra-amount"
        label={copyOf('firm.bill.amount')}
        hint={copyOf('firm.eng.currencyHint')}
        value={form.amount}
        onChangeText={(amount) => set({ amount })}
        keyboardType="decimal-pad"
        {...(problem === 'amount' ? { error: copyOf('firm.eng.amountInvalid') } : {})}
      />
      <PrimaryButton
        testID="extra-save"
        label={copyOf('firm.bill.addExtra')}
        loading={ctx.busy}
        onPress={() => {
          setShown(true);
          if (extraProblem(form)) return;
          void ctx.writes.create(extraBody(form)).then((ok) => {
            if (ok) {
              setForm({ ...start, clientId: form.clientId });
              setShown(false);
            }
          });
        }}
      />
    </View>
  );
}
