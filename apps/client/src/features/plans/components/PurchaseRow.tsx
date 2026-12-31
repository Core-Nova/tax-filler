import { useState } from 'react';
import { View } from 'react-native';
import { LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { formatDate } from '../../../i18n/dates';
import type { Language, MessageKey } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { formatMoney } from '../../finish';
import {
  type PlanPurchase,
  isEnded,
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
import type { EndingFlow } from '../hooks/useEnding';
import type { PlanPaymentFlow } from '../hooks/usePlanPayment';
import type { WithdrawalFlow } from '../hooks/useWithdrawal';
import { EndContract } from './EndContract';
import { PlanConfirmationText } from './PlanConfirmation';
import { WithdrawalConfirm } from './WithdrawalConfirm';

type T = (key: MessageKey) => string;

/** The dates of a purchase by its state: active, ended early or withdrawn from. */
function Dates({ purchase, t, lang }: Readonly<{ purchase: PlanPurchase; t: T; lang: Language }>) {
  if (isWithdrawn(purchase)) return <WithdrawnDetails purchase={purchase} t={t} lang={lang} />;
  if (isEnded(purchase)) return <EndedDetails purchase={purchase} t={t} lang={lang} />;
  return <ActiveDates purchase={purchase} t={t} lang={lang} />;
}

function statusKey(p: PlanPurchase): MessageKey {
  if (isWithdrawn(p)) return 'plans.status.withdrawn';
  if (isEnded(p)) return 'plans.status.ended';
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
          {fill(t(purchase.earlyStart ? 'plans.row.rightEnded' : 'plans.row.performed'), {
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
      <RefundStatus state={withdrawal} t={t} lang={lang} />
    </>
  );
}

/** The day an ended contract ended and what it pays back (V42). */
function EndedDetails({
  purchase,
  t,
  lang,
}: Readonly<{ purchase: PlanPurchase; t: T; lang: Language }>) {
  const ending = purchase.ending;
  if (!ending) return null;
  const refund = formatMoney(ending.refund.amount, ending.refund.currency, lang);
  return (
    <>
      <Text testID="plan-ended-on">
        {fill(t('plans.row.endedOn'), { when: whenText(ending.endedAt, lang) })}
      </Text>
      <Text testID="plan-refund">{fill(t('plans.row.refund'), { amount: refund })}</Text>
      <RefundStatus state={ending} t={t} lang={lang} />
    </>
  );
}

/** Where a refund stands (owed, paid on a date, failed); nothing for a status the app does not know. */
function RefundStatus({
  state,
  t,
  lang,
}: Readonly<{
  state: { refundStatus?: string; refundPaidAt?: string };
  t: T;
  lang: Language;
}>) {
  const colors = useColors();
  const key = refundStatusKey(state.refundStatus);
  if (!key) return null;
  const paidOn = state.refundPaidAt ? formatDate(sofiaDay(state.refundPaidAt), lang) : '';
  const failed = state.refundStatus === 'failed';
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
  ending,
}: Readonly<{
  purchase: PlanPurchase;
  flow: WithdrawalFlow;
  payment?: PlanPaymentFlow;
  ending?: EndingFlow;
}>) {
  const [reading, setReading] = useState(false);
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
      <Dates purchase={purchase} t={t} lang={lang} />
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
      {ending && purchase.canEnd ? <EndContract id={purchase.id} ending={ending} /> : null}
      {reading ? (
        <PlanConfirmationText
          id={purchase.id}
          onClose={() => {
            setReading(false);
          }}
        />
      ) : (
        <LinkButton
          testID={`plan-confirmation-${purchase.id}`}
          label={t('plans.confirmation.open')}
          align="flex-start"
          onPress={() => {
            setReading(true);
          }}
        />
      )}
      {failure ? (
        <Text color={colors.error} accessibilityRole="alert" testID="plan-withdraw-error">
          {failureKey ? t(failureKey) : errorText(failure)}
        </Text>
      ) : null}
    </View>
  );
}
