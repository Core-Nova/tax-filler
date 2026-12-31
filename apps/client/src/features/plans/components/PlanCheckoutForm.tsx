import { View } from 'react-native';
import { PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { PlanCheckout } from '../hooks/usePlanCheckout';
import {
  type PlanOffer,
  type PlanTrader,
  checkoutErrorKey,
  contractErrorKey,
  needsReturn,
  offerTexts,
} from '../model/plans';
import { OrderSummary } from './OrderSummary';
import { PlanTerms } from './PlanTerms';
import { ReturnChoice } from './ReturnChoice';
import { PlanOptions } from './PlanOptions';
import { PurchaseConsent } from './PurchaseConsent';

/**
 * What the checkout says about the right of withdrawal (ЗЗП чл. 50, 55, 57 [verify]: draft wording until a lawyer has
 * read it): 14 days without a reason, and that an early start ends the right once the service is fully performed.
 */
function RightOfWithdrawal({ offer }: Readonly<{ offer: PlanOffer | undefined }>) {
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
      {offer ? (
        <Text color={colors.textSecondary} testID="plan-checkout-performed">
          {t(performedKey(offer))}
        </Text>
      ) : null}
    </View>
  );
}

/** When the service counts as performed in full (ЗЗП чл. 47, ал. 1, т. 11 [verify]), by the plan's type. */
function performedKey(offer: PlanOffer) {
  return needsReturn(offer)
    ? ('plans.checkout.performed.oneReturn' as const)
    : ('plans.checkout.performed.term' as const);
}

/** The messages above the button: the terms changed, or the failure at its place. */
function Notices({ checkout }: Readonly<{ checkout: PlanCheckout }>) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const code = checkout.error;
  const key =
    checkout.returnError ?? (code ? (checkoutErrorKey(code) ?? contractErrorKey(code)) : undefined);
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
 * The form: plans, the return of a one-return plan, the right of withdrawal, the plan's terms, the two early-start boxes
 * and, directly above the one button, what is ordered and from whom (ЗЗП чл. 47, ал. 1, чл. 49, ал. 2 [verify]). With payments
 * on (V31) it says that the price is paid next on the provider's page; otherwise that nothing is charged. The button
 * carries only the words of ЗЗП чл. 49, ал. 2 either way: the press makes the contract and the price owed.
 */
export function PlanCheckoutForm({
  offers,
  checkout,
  takesPayment,
  trader,
}: Readonly<{
  offers: PlanOffer[];
  checkout: PlanCheckout;
  /** Who sells the plans; without it, or without the plan's texts, nothing can be ordered. */
  trader: PlanTrader | undefined;
  /** V31: the purchase is then paid on the provider's page (else it is only recorded). */
  takesPayment: boolean;
}>) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const offer = checkout.offer;
  const texts = offer ? offerTexts(offer, lang) : undefined;
  return (
    <View style={{ gap: space.lg }} testID="plan-checkout-form">
      <PlanOptions offers={offers} chosen={checkout.offer?.key} onChoose={checkout.choose} />
      {offer && needsReturn(offer) ? (
        <ReturnChoice chosen={checkout.target} onChoose={checkout.chooseReturn} />
      ) : null}
      <RightOfWithdrawal offer={offer} />
      {offer ? <PlanTerms key={offer.key} offer={offer} /> : null}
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
      {offer && texts && trader ? (
        <OrderSummary offer={offer} texts={texts} trader={trader} />
      ) : null}
      {offer && !(texts && trader) ? (
        <Text color={colors.error} accessibilityRole="alert" testID="plan-checkout-incomplete">
          {t('plans.checkout.incomplete')}
        </Text>
      ) : null}
      <PrimaryButton
        testID="plan-checkout-buy"
        label={t('plans.checkout.buy')}
        disabled={!checkout.canBuy || !texts || !trader}
        loading={checkout.busy}
        onPress={checkout.buy}
      />
    </View>
  );
}
