import { useFlag } from '../../flags/useFlag';
import { usePlanPurchases } from '../hooks/usePlanPurchases';
import { useWithdrawal } from '../hooks/useWithdrawal';
import { PlansView } from './PlansView';

/** "Paid plans" with its data (V14, client flag `billing.withdrawal`): nothing is read or shown while the flag is off. */
export function PlansSection() {
  const on = useFlag('billing.withdrawal');
  const plans = usePlanPurchases(on);
  const flow = useWithdrawal();
  if (!on) return null;
  return <PlansView state={plans.state} flow={flow} onRetry={plans.reload} />;
}
