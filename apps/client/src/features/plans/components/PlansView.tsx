import { ActivityIndicator, View } from 'react-native';
import { LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { formatMoney } from '../../finish';
import type { PlanPurchasesState } from '../hooks/usePlanPurchases';
import type { PlanPaymentFlow } from '../hooks/usePlanPayment';
import type { WithdrawalFlow } from '../hooks/useWithdrawal';
import { type PaymentReturn, type PlanPurchase, whenText } from '../model/plans';
import { PurchaseRow } from './PurchaseRow';

interface PlansViewProps {
  state: PlanPurchasesState;
  flow: WithdrawalFlow;
  onRetry: () => void;
  /** Opens the checkout; absent while no plan is on offer (or the person may not buy). */
  onChoose?: () => void;
  /** V31: "Pay" on a purchase whose price is due. */
  payment?: PlanPaymentFlow;
  /** V31: the provider just sent the person back (`?payment=`). */
  paymentReturn?: PaymentReturn;
}

/** V31: the way back from the provider's page: paid (the list shows it once billing has the notice) or left unpaid. */
function PaymentReturnNotice({ value }: Readonly<{ value: PaymentReturn }>) {
  const { t } = useI18n();
  const colors = useColors();
  const paid = value === 'paid';
  return (
    <View role="status" aria-live="polite">
      <Text testID="plan-payment-return" color={paid ? colors.success : colors.textSecondary}>
        {t(paid ? 'plans.payment.returnPaid' : 'plans.payment.returnCancelled')}
      </Text>
    </View>
  );
}

/** After a withdrawal: the statement was received, when, that the e-mail is on its way, and the refund. */
function Received({ purchase }: Readonly<{ purchase: PlanPurchase }>) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const withdrawal = purchase.withdrawal;
  if (!withdrawal) return null;
  const when = whenText(withdrawal.receivedAt, lang);
  const amount = formatMoney(withdrawal.refund.amount, withdrawal.refund.currency, lang);
  return (
    <View style={{ gap: space.xs }} role="status" aria-live="polite" testID="plan-received">
      <Text variant="answer" color={colors.success}>
        {t('plans.received.title')}
      </Text>
      <Text>{fill(t('plans.received.when'), { when })}</Text>
      <Text>{t('plans.received.mail')}</Text>
      <Text>{fill(t('plans.received.refund'), { amount })}</Text>
    </View>
  );
}

function Body({ state, flow, onRetry, payment }: Readonly<PlansViewProps>) {
  const { t } = useI18n();
  const colors = useColors();
  if (state.status === 'loading') {
    return <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />;
  }
  if (state.status === 'error') {
    return (
      <View style={{ gap: space.sm }}>
        <Text color={colors.error} accessibilityRole="alert" testID="plans-load-error">
          {t('plans.loadFailed')}
        </Text>
        <LinkButton testID="plans-retry" label={t('common.tryAgain')} onPress={onRetry} />
      </View>
    );
  }
  if (state.status === 'hidden') return null;
  if (state.items.length === 0) return <Text testID="plans-none">{t('plans.none')}</Text>;
  return (
    <>
      {flow.received ? <Received purchase={flow.received} /> : null}
      {state.items.map((p) => (
        <PurchaseRow key={p.id} purchase={p} flow={flow} {...(payment ? { payment } : {})} />
      ))}
    </>
  );
}

/** "Paid plans" on the account screen (V14): the purchases and the withdrawal function. Nothing when the account may not see them. */
export function PlansView(props: Readonly<PlansViewProps>) {
  const { t } = useI18n();
  const colors = useColors();
  if (props.state.status === 'hidden') return null;
  return (
    <View style={{ gap: space.md }} testID="plans-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('plans.title')}
      </Text>
      <Text>{t('plans.intro')}</Text>
      {props.paymentReturn ? <PaymentReturnNotice value={props.paymentReturn} /> : null}
      <Body {...props} />
      {props.onChoose && props.state.status !== 'loading' ? (
        <SecondaryButton testID="plans-choose" label={t('plans.choose')} onPress={props.onChoose} />
      ) : null}
    </View>
  );
}
