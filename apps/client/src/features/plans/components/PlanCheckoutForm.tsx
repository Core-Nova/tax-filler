import { View } from 'react-native';
import { LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { PlanCheckout } from '../hooks/usePlanCheckout';
import { type PlanOffer, checkoutErrorKey } from '../model/plans';
import { PlanOptions } from './PlanOptions';
import { PurchaseConsent } from './PurchaseConsent';

/**
 * What the checkout says about the right of withdrawal (ЗЗП чл. 50, 55, 57 [verify]: draft wording until a lawyer has
 * read it): 14 days without a reason, and that an early start ends the right once the service is fully performed.
 */
function RightOfWithdrawal() {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.xs }} role="group" aria-label={t('plans.checkout.right.title')}>
      <Text variant="label" accessibilityRole="header">
        {t('plans.checkout.right.title')}
      </Text>
      <Text color={colors.textSecondary} testID="plan-checkout-right">
        {t('plans.checkout.right.text')}
      </Text>
    </View>
  );
}

/** The messages above the button: the terms changed, or the failure at its place. */
function Notices({ checkout }: Readonly<{ checkout: PlanCheckout }>) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const key = checkout.error ? checkoutErrorKey(checkout.error) : undefined;
  return (
    <>
      {checkout.termsChanged ? (
        <Text color={colors.error} accessibilityRole="alert" testID="plan-checkout-terms-changed">
          {t('plans.checkout.termsChanged')}
        </Text>
      ) : null}
      {checkout.error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="plan-checkout-error">
          {key ? t(key) : errorText(checkout.error)}
        </Text>
      ) : null}
    </>
  );
}

/**
 * The form: plans, the right of withdrawal, the terms, the two early-start boxes and the one button. With payments
 * on (V31) it says that the price is paid next on the provider's page; otherwise that nothing is charged. The button
 * carries only the words of ЗЗП чл. 49, ал. 2 either way: the press makes the contract and the price owed.
 */
export function PlanCheckoutForm({
  offers,
  checkout,
  onTerms,
  takesPayment,
}: Readonly<{
  offers: PlanOffer[];
  checkout: PlanCheckout;
  onTerms: () => void;
  /** V31: the purchase is then paid on the provider's page (else it is only recorded). */
  takesPayment: boolean;
}>) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.lg }} testID="plan-checkout-form">
      <PlanOptions offers={offers} chosen={checkout.offer?.key} onChoose={checkout.choose} />
      <RightOfWithdrawal />
      {checkout.offer ? (
        <LinkButton
          testID="plan-checkout-terms"
          label={fill(t('plans.checkout.terms'), { version: checkout.offer.termsVersion })}
          onPress={onTerms}
          align="flex-start"
        />
      ) : null}
      <PurchaseConsent value={checkout.consent} onChange={checkout.setConsent} />
      {takesPayment ? (
        <Text color={colors.textSecondary} testID="plan-checkout-pay-next">
          {t('plans.checkout.payNext')}
        </Text>
      ) : (
        <Text color={colors.textSecondary} testID="plan-checkout-no-payment">
          {t('plans.checkout.noPayment')}
        </Text>
      )}
      <Notices checkout={checkout} />
      <PrimaryButton
        testID="plan-checkout-buy"
        label={t('plans.checkout.buy')}
        disabled={!checkout.canBuy}
        loading={checkout.busy}
        onPress={checkout.buy}
      />
    </View>
  );
}
