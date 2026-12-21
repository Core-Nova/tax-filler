import { PlanCheckoutScreen } from '../../features/plans/components/PlanCheckoutScreen';

/** "Choose a plan" (V31): the checkout of a paid plan, behind the client flag `billing.withdrawal`. */
export default function AccountPlansRoute() {
  return <PlanCheckoutScreen />;
}
