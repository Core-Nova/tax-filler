import { ActivityIndicator, View } from 'react-native';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { PlanCheckout } from '../hooks/usePlanCheckout';
import type { PlanPaymentFlow } from '../hooks/usePlanPayment';
import { payErrorKey } from '../model/plans';
import type { PlanOffersState } from '../hooks/usePlanOffers';
import { PlanCheckoutForm } from './PlanCheckoutForm';

interface PlanCheckoutViewProps {
  /** `hidden`: the flag is off or the list answered 403 or 404. */
  offers: PlanOffersState;
  checkout: PlanCheckout;
  onRetry: () => void;
  onTerms: () => void;
  onBack: () => void;
  /** V31: opens the provider's page for the purchase just made. */
  payment: PlanPaymentFlow;
}

/** V31: the purchase is recorded and its price is due: "Pay" opens the provider's page. */
function PayNow({ id, payment }: Readonly<{ id: string; payment: PlanPaymentFlow }>) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const failure = payment.error?.id === id ? payment.error.code : undefined;
  const key = failure ? payErrorKey(failure) : undefined;
  return (
    <>
      {failure ? (
        <Text color={colors.error} accessibilityRole="alert" testID="plan-checkout-pay-error">
          {key ? t(key) : errorText(failure)}
        </Text>
      ) : null}
      <PrimaryButton
        testID="plan-checkout-pay"
        label={t('plans.payment.pay')}
        loading={payment.payingId === id}
        onPress={() => {
          payment.pay(id);
        }}
      />
    </>
  );
}

/**
 * After the purchase: what was recorded and the way back to the account page; with a price due (V31) "Pay" first,
 * otherwise that no card was charged.
 */
function Done({
  checkout,
  onBack,
  payment,
}: Readonly<{ checkout: PlanCheckout; onBack: () => void; payment: PlanPaymentFlow }>) {
  const { t } = useI18n();
  const colors = useColors();
  const done = checkout.done;
  const plan = done?.planKey ?? '';
  const due = done?.payment?.status === 'due' ? done : undefined;
  return (
    <View style={{ gap: space.md }} role="status" aria-live="polite" testID="plan-checkout-done">
      <Text variant="answer" color={colors.success}>
        {t('plans.checkout.done.title')}
      </Text>
      <Text testID="plan-checkout-done-text">
        {fill(t(due ? 'plans.checkout.done.textDue' : 'plans.checkout.done.text'), { plan })}
      </Text>
      {due ? <PayNow id={due.id} payment={payment} /> : null}
      {due ? (
        <LinkButton
          testID="plan-checkout-done-back"
          label={t('plans.checkout.done.later')}
          onPress={onBack}
        />
      ) : (
        <PrimaryButton
          testID="plan-checkout-done-back"
          label={t('plans.checkout.done.back')}
          onPress={onBack}
        />
      )}
    </View>
  );
}

function Body(props: Readonly<PlanCheckoutViewProps>) {
  const { t } = useI18n();
  const colors = useColors();
  const { offers, checkout } = props;
  if (checkout.done) {
    return <Done checkout={checkout} onBack={props.onBack} payment={props.payment} />;
  }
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
  return (
    <PlanCheckoutForm
      offers={offers.items}
      checkout={checkout}
      onTerms={props.onTerms}
      takesPayment={offers.takesPayment}
    />
  );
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
