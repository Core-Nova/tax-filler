import { type Href, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { useFlag } from '../../flags/useFlag';
import { usePlanOffers } from '../hooks/usePlanOffers';
import { usePlanPurchases } from '../hooks/usePlanPurchases';
import { useWithdrawal } from '../hooks/useWithdrawal';
import { PlansView } from './PlansView';

/**
 * "Paid plans" with its data (V14, client flag `billing.withdrawal`): nothing is read or shown while the flag is off.
 * "Choose a plan" (V31) leads to the checkout and shows only while the plans on offer are not empty.
 */
export function PlansSection() {
  const on = useFlag('billing.withdrawal');
  const plans = usePlanPurchases(on);
  const offers = usePlanOffers(on);
  const flow = useWithdrawal();
  const router = useRouter();
  const choose = useCallback(() => {
    router.push('/account/plans' as Href);
  }, [router]);
  if (!on) return null;
  const canChoose = offers.state.status === 'ready' && offers.state.items.length > 0;
  return (
    <PlansView
      state={plans.state}
      flow={flow}
      onRetry={plans.reload}
      {...(canChoose ? { onChoose: choose } : {})}
    />
  );
}
