import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useFlag } from '../../flags/useFlag';
import { useClearQuery } from '../../links/navigation';
import { useEnding } from '../hooks/useEnding';
import { usePlanOffers } from '../hooks/usePlanOffers';
import { usePlanPayment } from '../hooks/usePlanPayment';
import { usePlanPurchases } from '../hooks/usePlanPurchases';
import { useWithdrawal } from '../hooks/useWithdrawal';
import { type PaymentReturn, paymentReturnOf } from '../model/plans';
import { PlansView } from './PlansView';
import '../../../i18n/planCatalog';

/**
 * The provider's way back (`/account?payment=paid|cancelled`, V31): kept as a notice, the query cleared, and the list
 * read again (the purchase may be paid now).
 */
function usePaymentReturn(reload: () => void): PaymentReturn | undefined {
  const { payment } = useLocalSearchParams<{ payment?: string | string[] }>();
  const [notice, setNotice] = useState<PaymentReturn | undefined>(() => paymentReturnOf(payment));
  const onPayment = useCallback(
    (value: string | string[]) => {
      setNotice(paymentReturnOf(value));
      reload();
    },
    [reload],
  );
  useClearQuery('payment', payment, onPayment);
  return notice;
}

/**
 * "Paid plans" with its data (V14, client flag `billing.withdrawal`): nothing is read or shown while the flag is off.
 * "Choose a plan" (V31) leads to the checkout and shows only while the plans on offer are not empty; "Pay" (V31) opens
 * the provider's page for a purchase whose price is due.
 */
export function PlansSection() {
  const on = useFlag('billing.withdrawal');
  const plans = usePlanPurchases(on);
  const offers = usePlanOffers(on);
  const flow = useWithdrawal();
  const ending = useEnding();
  const payment = usePlanPayment();
  const { reload } = plans;
  // refetch ignores `enabled`: with the flag off billing is not asked
  const reloadIfOn = useCallback(() => {
    if (on) reload();
  }, [on, reload]);
  const paymentReturn = usePaymentReturn(reloadIfOn);
  const router = useRouter();
  const choose = useCallback(() => {
    router.push('/account/plans');
  }, [router]);
  if (!on) return null;
  const canChoose = offers.state.status === 'ready' && offers.state.items.length > 0;
  return (
    <PlansView
      state={plans.state}
      flow={flow}
      ending={ending}
      onRetry={plans.reload}
      payment={payment}
      {...(paymentReturn ? { paymentReturn } : {})}
      {...(canChoose ? { onChoose: choose } : {})}
    />
  );
}
