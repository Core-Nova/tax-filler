import { ActivityIndicator, View } from 'react-native';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { PlanCheckout } from '../hooks/usePlanCheckout';
import type { PlanOffersState } from '../hooks/usePlanOffers';
import { PlanCheckoutForm } from './PlanCheckoutForm';

interface PlanCheckoutViewProps {
  /** `hidden`: the flag is off or the list answered 403 or 404. */
  offers: PlanOffersState;
  checkout: PlanCheckout;
  onRetry: () => void;
  onTerms: () => void;
  onBack: () => void;
}

/** After the purchase: what was recorded, that no card was charged, and the way back to the account page. */
function Done({ checkout, onBack }: Readonly<{ checkout: PlanCheckout; onBack: () => void }>) {
  const { t } = useI18n();
  const colors = useColors();
  const plan = checkout.done?.planKey ?? '';
  return (
    <View style={{ gap: space.md }} role="status" aria-live="polite" testID="plan-checkout-done">
      <Text variant="answer" color={colors.success}>
        {t('plans.checkout.done.title')}
      </Text>
      <Text>{fill(t('plans.checkout.done.text'), { plan })}</Text>
      <PrimaryButton
        testID="plan-checkout-done-back"
        label={t('plans.checkout.done.back')}
        onPress={onBack}
      />
    </View>
  );
}

function Body(props: Readonly<PlanCheckoutViewProps>) {
  const { t } = useI18n();
  const colors = useColors();
  const { offers, checkout } = props;
  if (checkout.done) return <Done checkout={checkout} onBack={props.onBack} />;
  if (offers.status === 'loading') {
    return <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />;
  }
  if (offers.status === 'hidden') {
    return <Text testID="plan-checkout-unavailable">{t('plans.checkout.unavailable')}</Text>;
  }
  if (offers.status === 'error') {
    return (
      <View style={{ gap: space.sm }}>
        <Text color={colors.error} accessibilityRole="alert" testID="plan-checkout-load-error">
          {t('plans.checkout.loadFailed')}
        </Text>
        <LinkButton
          testID="plan-checkout-retry"
          label={t('common.tryAgain')}
          onPress={props.onRetry}
        />
      </View>
    );
  }
  if (offers.items.length === 0) {
    return <Text testID="plan-checkout-empty">{t('plans.checkout.none')}</Text>;
  }
  return <PlanCheckoutForm offers={offers.items} checkout={checkout} onTerms={props.onTerms} />;
}

/** The checkout screen of the paid plans (V31); separate from the route so a test can render it with any state. */
export function PlanCheckoutView(props: Readonly<PlanCheckoutViewProps>) {
  const { t } = useI18n();
  return (
    <Screen
      scroll
      footer={
        <LinkButton
          testID="plan-checkout-back"
          label={t('plans.checkout.back')}
          onPress={props.onBack}
        />
      }
    >
      <Text variant="question" accessibilityRole="header" testID="plan-checkout-title">
        {t('plans.checkout.title')}
      </Text>
      <Body {...props} />
    </Screen>
  );
}
