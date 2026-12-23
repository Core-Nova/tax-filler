import { useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Screen } from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';
import { useFlag } from '../../flags/useFlag';
import { usePlanCheckout } from '../hooks/usePlanCheckout';
import { usePlanPayment } from '../hooks/usePlanPayment';
import { type PlanOffersState, usePlanOffers } from '../hooks/usePlanOffers';
import { PlanCheckoutView } from './PlanCheckoutView';

const HIDDEN: PlanOffersState = { status: 'hidden' };

function SignedInCheckout({ enabled }: Readonly<{ enabled: boolean }>) {
  const router = useRouter();
  const offers = usePlanOffers(enabled);
  const items = offers.state.status === 'ready' ? offers.state.items : [];
  const checkout = usePlanCheckout(items);
  const payment = usePlanPayment();
  const back = useCallback(() => {
    router.replace('/account');
  }, [router]);
  const terms = useCallback(() => {
    router.push('/legal/terms');
  }, [router]);
  return (
    <PlanCheckoutView
      offers={enabled ? offers.state : HIDDEN}
      checkout={checkout}
      onRetry={offers.reload}
      onTerms={terms}
      onBack={back}
      payment={payment}
    />
  );
}

/**
 * `/account/plans` (V31, client flag `billing.withdrawal`): the checkout of a paid plan. Signed out goes to the start;
 * with the flag off, or when the list answers 403 or 404 (acting for a client), the page says it is not available.
 */
export function PlanCheckoutScreen() {
  const { state } = useAuth();
  const router = useRouter();
  const colors = useColors();
  const { t } = useI18n();
  const enabled = useFlag('billing.withdrawal');
  useEffect(() => {
    if (state.status === 'signedOut') router.replace('/');
  }, [state.status, router]);
  if (state.status !== 'signedIn') {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
        </View>
      </Screen>
    );
  }
  return <SignedInCheckout enabled={enabled} />;
}
