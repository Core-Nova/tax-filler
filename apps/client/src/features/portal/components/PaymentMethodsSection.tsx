import { View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { Card, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../firm/hooks/useCopy';
import type { MethodKind, SavedMethod, SavedMethodList } from '../api/paymentMethodsApi';
import { usePaymentMethods, useInvoicePayment } from '../hooks/usePaymentMethods';
import { usePortal } from '../hooks/PortalProvider';
import { clientIds } from '../model/entities';
import {
  type AttemptNote,
  attemptNote,
  cardOf,
  kindsToAdd,
  methodRow,
  paymentOnItsWay,
} from '../model/paymentMethods';
import { openCheckout } from '../model/open';

function MethodLine({
  method,
  busy,
  onRemove,
}: {
  method: SavedMethod;
  busy: boolean;
  onRemove: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const row = methodRow(method);
  const title = copyOf(row.titleKey, row.values);
  return (
    <View style={{ gap: space.xs }} testID={`method-${row.id}`}>
      <Text variant="answer">{title}</Text>
      {row.expiry ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('portal.methods.expiry', { date: row.expiry })}
        </Text>
      ) : null}
      {busy ? null : (
        <DangerAction
          compact
          testID={`method-remove-${row.id}`}
          label={copyOf('portal.methods.remove')}
          accessibilityLabel={copyOf('portal.methods.removeNamed', { name: title })}
          onConfirm={onRemove}
        />
      )}
    </View>
  );
}

/** The saved methods of one client group and buttons to add the kinds it has none of. */
export function PaymentMethodsView({
  list,
  clientId,
  busy,
  problem,
  onAdd,
  onRemove,
}: {
  list: SavedMethodList;
  clientId: string | undefined;
  busy: boolean;
  problem: string | null;
  onAdd: (kind: MethodKind) => void;
  onRemove: (id: string) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const mine = list.items.filter((m) => m.clientId === clientId);
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="payment-methods">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('portal.methods.title')}
        </Text>
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('portal.methods.note')}
        </Text>
        {mine.length === 0 ? (
          <Text testID="payment-methods-empty">{copyOf('portal.methods.empty')}</Text>
        ) : null}
        {mine.map((m) => (
          <MethodLine key={m.id} method={m} busy={busy} onRemove={() => onRemove(m.id)} />
        ))}
        {problem ? (
          <Text testID="payment-methods-problem" color={colors.error} accessibilityRole="alert">
            {copyOf('portal.methods.failed')}
          </Text>
        ) : null}
        {kindsToAdd(list.offered, list.items, clientId).map((kind) => (
          <SecondaryButton
            key={kind}
            testID={`method-add-${kind}`}
            label={copyOf(`portal.methods.add.${kind}`)}
            onPress={() => onAdd(kind)}
          />
        ))}
      </View>
    </Card>
  );
}

/** Account tab: the chosen client group's saved card and mandate; nothing when the firm offers neither. */
export function PaymentMethodsSection() {
  const { entities, client } = usePortal();
  const clientId = client ?? clientIds(entities)[0];
  const { data, busy, problem, add, drop } = usePaymentMethods();
  if (!data || !clientId) return null;
  return (
    <PaymentMethodsView
      list={data}
      clientId={clientId}
      busy={busy}
      problem={problem}
      onAdd={(kind) => add(clientId, kind)}
      onRemove={drop}
    />
  );
}

/** What the invoice screen shows about saved methods: the latest payment's state and Pay with the saved card. */
export function SavedPaymentView({
  card,
  note,
  payable,
  paying,
  problem,
  onPay,
  onAction,
}: {
  card: SavedMethod | undefined;
  note: AttemptNote | null;
  payable: boolean;
  paying: boolean;
  /** The problem code of the last charge (null when it started); `payment_in_progress` has its own text. */
  problem: string | null;
  onPay: () => void;
  /** Opens the bank's step at the address of the note. */
  onAction: (url: string) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const toneColor = note?.tone === 'error' ? colors.error : colors.textSecondary;
  return (
    <View style={{ gap: space.sm }} testID="saved-payment">
      {note ? (
        <Text
          testID="attempt-note"
          color={toneColor}
          accessibilityRole={note.tone === 'error' ? 'alert' : 'text'}
        >
          {copyOf(note.key, note.values)}
        </Text>
      ) : null}
      {note?.actionUrl ? (
        <PrimaryButton
          testID="pay-action"
          label={copyOf('portal.attempt.openBank')}
          onPress={() => note.actionUrl && onAction(note.actionUrl)}
        />
      ) : null}
      {problem ? (
        <Text testID="charge-failed" color={colors.error} accessibilityRole="alert">
          {copyOf(
            problem === 'payment_in_progress'
              ? 'portal.methods.inProgress'
              : 'portal.methods.chargeFailed',
          )}
        </Text>
      ) : null}
      {card && payable ? (
        <PrimaryButton
          testID="pay-saved"
          label={copyOf('portal.methods.payWith', methodRow(card).values)}
          onPress={onPay}
          loading={paying}
        />
      ) : null}
    </View>
  );
}

/** The invoice's saved-method payment: shown under the invoice; nothing when the firm offers no saved methods. */
export function SavedPaymentSection({
  invoiceId,
  clientId,
  payable,
}: {
  invoiceId: string;
  clientId: string | undefined;
  payable: boolean;
}) {
  const { lang } = useI18n();
  const methods = usePaymentMethods();
  const payment = useInvoicePayment(invoiceId);
  if (!methods.data) return null;
  const card = cardOf(methods.data.items, clientId);
  return (
    <SavedPaymentView
      card={card}
      note={attemptNote(payment.attempts, lang)}
      payable={payable && !paymentOnItsWay(payment.attempts)}
      paying={payment.paying}
      problem={payment.problem}
      onPay={() => card && payment.pay(card.id)}
      onAction={(url) => void openCheckout(url)}
    />
  );
}
