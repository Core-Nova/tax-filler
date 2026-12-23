import { View } from 'react-native';
import { PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { formatDate } from '../../../i18n/dates';
import type { Language, MessageKey } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { formatMoney } from '../../finish';
import {
  type PlanPurchase,
  isPaymentDue,
  isWithdrawn,
  lastWithdrawalDay,
  payErrorKey,
  paymentStatusKey,
  refundStatusKey,
  sofiaDay,
  whenText,
  withdrawalErrorKey,
} from '../model/plans';
import type { PlanPaymentFlow } from '../hooks/usePlanPayment';
import type { WithdrawalFlow } from '../hooks/useWithdrawal';
import { WithdrawalConfirm } from './WithdrawalConfirm';

type T = (key: MessageKey) => string;

function statusKey(p: PlanPurchase): MessageKey {
  if (isWithdrawn(p)) return 'plans.status.withdrawn';
  return p.status === 'active' ? 'plans.status.active' : 'plans.status.other';
}

/** The dates of an active purchase: when it was made and the last day to withdraw (or that the period is over). */
function ActiveDates({
  purchase,
  t,
  lang,
}: Readonly<{ purchase: PlanPurchase; t: T; lang: Language }>) {
  const last = formatDate(lastWithdrawalDay(purchase.withdrawalEndsAt), lang);
  return (
    <>
      <Text testID="plan-concluded">
        {fill(t('plans.row.concluded'), { date: formatDate(sofiaDay(purchase.concludedAt), lang) })}
      </Text>
      {purchase.performedAt ? (
        <Text testID="plan-right-ended">
          {fill(t('plans.row.rightEnded'), {
            date: formatDate(sofiaDay(purchase.performedAt), lang),
          })}
        </Text>
      ) : (
        <PeriodLine purchase={purchase} t={t} last={last} />
      )}
    </>
  );
}

/** The last day to withdraw while the right runs, or that the period is over. */
function PeriodLine({
  purchase,
  t,
  last,
}: Readonly<{ purchase: PlanPurchase; t: T; last: string }>) {
  return (
    <>
      <Text testID={purchase.canWithdraw ? 'plan-last-day' : 'plan-period-over'}>
        {fill(t(purchase.canWithdraw ? 'plans.row.lastDay' : 'plans.row.periodOver'), {
          date: last,
        })}
      </Text>
    </>
  );
}

/** What a withdrawn purchase shows: the day the statement was received and the refund, as the API wrote it. */
function WithdrawnDetails({
  purchase,
  t,
  lang,
}: Readonly<{ purchase: PlanPurchase; t: T; lang: Language }>) {
  const withdrawal = purchase.withdrawal;
  if (!withdrawal) return null;
  const refund = formatMoney(withdrawal.refund.amount, withdrawal.refund.currency, lang);
  return (
    <>
      <Text testID="plan-withdrawn-on">
        {fill(t('plans.row.withdrawnOn'), { when: whenText(withdrawal.receivedAt, lang) })}
      </Text>
      <Text testID="plan-refund">{fill(t('plans.row.refund'), { amount: refund })}</Text>
      <RefundStatus purchase={purchase} t={t} lang={lang} />
    </>
  );
}

/** Where the refund of a withdrawal stands (owed, paid on a date, failed); nothing for a status the app does not know. */
function RefundStatus({
  purchase,
  t,
  lang,
}: Readonly<{ purchase: PlanPurchase; t: T; lang: Language }>) {
  const colors = useColors();
  const withdrawal = purchase.withdrawal;
  const key = refundStatusKey(withdrawal?.refundStatus);
  if (!withdrawal || !key) return null;
  const paidOn = withdrawal.refundPaidAt ? formatDate(sofiaDay(withdrawal.refundPaidAt), lang) : '';
  const failed = withdrawal.refundStatus === 'failed';
  return (
    <Text
      testID="plan-refund-status"
      color={failed ? colors.error : colors.textSecondary}
      accessibilityRole={failed ? 'alert' : undefined}
    >
      {fill(t(key), { date: paidOn })}
    </Text>
  );
}

/** V31: where paying the price stands (due, paid on a date) and, while due, "Pay" with its failure. */
function Payment({
  purchase,
  payment,
  t,
  lang,
}: Readonly<{
  purchase: PlanPurchase;
  payment: PlanPaymentFlow | undefined;
  t: T;
  lang: Language;
}>) {
  const { errorText } = useI18n();
  const colors = useColors();
  const key = paymentStatusKey(purchase.payment?.status);
  if (!key) return null;
  const paidAt = purchase.payment?.paidAt;
  const failure = payment?.error?.id === purchase.id ? payment.error.code : undefined;
  const failureKey = failure ? payErrorKey(failure) : undefined;
  return (
    <>
      <Text testID="plan-payment-status" color={colors.textSecondary}>
        {fill(t(key), { date: paidAt ? formatDate(sofiaDay(paidAt), lang) : '' })}
      </Text>
      {payment && isPaymentDue(purchase) ? (
        <PrimaryButton
          testID={`plan-pay-${purchase.id}`}
          label={t('plans.payment.pay')}
          loading={payment.payingId === purchase.id}
          onPress={() => {
            payment.pay(purchase.id);
          }}
        />
      ) : null}
      {failure ? (
        <Text color={colors.error} accessibilityRole="alert" testID="plan-pay-error">
          {failureKey ? t(failureKey) : errorText(failure)}
        </Text>
      ) : null}
    </>
  );
}

/** One purchase: plan, dates, status, the payment (V31) and, while the period runs, "Withdraw from the contract here". */
export function PurchaseRow({
  purchase,
  flow,
  payment,
}: Readonly<{ purchase: PlanPurchase; flow: WithdrawalFlow; payment?: PlanPaymentFlow }>) {
  const { t, lang, errorText } = useI18n();
  const colors = useColors();
  const confirming = flow.confirmingId === purchase.id;
  const failure = flow.error?.id === purchase.id ? flow.error.code : undefined;
  const failureKey = failure ? withdrawalErrorKey(failure) : undefined;
  const name = fill(t('plans.row.name'), { plan: purchase.planKey });
  return (
    <View style={{ gap: space.xs }} role="group" aria-label={name} testID={`plan-${purchase.id}`}>
      <Text variant="answer">{name}</Text>
      <Text color={colors.textSecondary} testID="plan-status">
        {fill(t('plans.row.status'), { status: t(statusKey(purchase)) })}
      </Text>
      {isWithdrawn(purchase) ? (
        <WithdrawnDetails purchase={purchase} t={t} lang={lang} />
      ) : (
        <ActiveDates purchase={purchase} t={t} lang={lang} />
      )}
      <Payment purchase={purchase} payment={payment} t={t} lang={lang} />
      {purchase.earlyStart ? (
        <Text variant="caption" color={colors.textSecondary}>
          {t('plans.row.earlyStart')}
        </Text>
      ) : null}
      {purchase.canWithdraw && !confirming ? (
        <SecondaryButton
          testID={`plan-withdraw-${purchase.id}`}
          label={t('plans.withdraw.open')}
          onPress={() => {
            flow.ask(purchase.id);
          }}
        />
      ) : null}
      {confirming ? (
        <WithdrawalConfirm
          purchase={purchase}
          busy={flow.busy}
          onConfirm={flow.confirm}
          onCancel={flow.cancel}
        />
      ) : null}
      {failure ? (
        <Text color={colors.error} accessibilityRole="alert" testID="plan-withdraw-error">
          {failureKey ? t(failureKey) : errorText(failure)}
        </Text>
      ) : null}
    </View>
  );
}
