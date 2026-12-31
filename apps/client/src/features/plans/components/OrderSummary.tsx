import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { formatMoney } from '../../finish';
import type { PlanOffer, PlanOfferTexts, PlanTrader } from '../model/plans';

function TraderLines({ trader }: Readonly<{ trader: PlanTrader }>) {
  const { t } = useI18n();
  const lines = [
    trader.name,
    trader.address,
    fill(t('plans.checkout.trader.number'), { number: trader.registrationNumber }),
    ...(trader.vatNumber
      ? [fill(t('plans.checkout.trader.vat'), { number: trader.vatNumber })]
      : []),
    fill(t('plans.checkout.trader.email'), { email: trader.email }),
    fill(t('plans.checkout.trader.phone'), { phone: trader.phone }),
  ];
  return (
    <View testID="plan-checkout-trader">
      <Text variant="label">{t('plans.checkout.trader.title')}</Text>
      {lines.map((line) => (
        <Text key={line}>{line}</Text>
      ))}
    </View>
  );
}

/**
 * What stands directly above the order button (ЗЗП чл. 47, ал. 1, т. 1, 5, 15, 16; чл. 49, ал. 2 [verify]): the plan's
 * name, what is included, the final price with the VAT statement, when it ends, and who sells it. The words about the
 * plan are billing's, by language; the price is the API's decimal string.
 */
export function OrderSummary({
  offer,
  texts,
  trader,
}: Readonly<{ offer: PlanOffer; texts: PlanOfferTexts; trader: PlanTrader }>) {
  const { t, lang } = useI18n();
  const colors = useColors();
  return (
    <View
      testID="plan-checkout-summary"
      role="group"
      aria-label={t('plans.checkout.summary')}
      style={{
        gap: space.sm,
        padding: space.md,
        borderRadius: radius.input,
        borderWidth: 1.5,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <Text variant="answer" accessibilityRole="header" aria-level={2}>
        {texts.name}
      </Text>
      <View>
        <Text variant="label">{t('plans.checkout.includes')}</Text>
        {texts.includes.map((item) => (
          <Text key={item}>{`• ${item}`}</Text>
        ))}
      </View>
      <View>
        <Text variant="answer" testID="plan-checkout-price">
          {formatMoney(offer.price.amount, offer.price.currency, lang)}
        </Text>
        <Text>{texts.vatStatement}</Text>
      </View>
      <Text>{texts.termStatement}</Text>
      <TraderLines trader={trader} />
    </View>
  );
}
