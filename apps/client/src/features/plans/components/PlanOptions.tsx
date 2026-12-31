import { View } from 'react-native';
import { Tap, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { formatMoney } from '../../finish';
import { type PlanOffer, offerTexts } from '../model/plans';

/** "19,90 € for 30 days": the price goes through the money formatter only, the term is a whole number of days. */
function useOfferLine() {
  const { t, lang } = useI18n();
  return (offer: PlanOffer): string => {
    const term =
      offer.termDays === 1
        ? t('plans.checkout.termOne')
        : fill(t('plans.checkout.termMany'), { days: String(offer.termDays) });
    const price = formatMoney(offer.price.amount, offer.price.currency, lang);
    return fill(t('plans.checkout.price'), { price, term });
  };
}

/** The plans on offer as one choice (a radio group), each by its own name. */
export function PlanOptions({
  offers,
  chosen,
  onChoose,
}: Readonly<{ offers: PlanOffer[]; chosen: string | undefined; onChoose: (key: string) => void }>) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const line = useOfferLine();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('plans.checkout.pick')}
      style={{ gap: space.sm }}
      testID="plan-offers"
    >
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('plans.checkout.pick')}
      </Text>
      {offers.map((offer) => {
        const checked = offer.key === chosen;
        const name =
          offerTexts(offer, lang)?.name ?? fill(t('plans.row.name'), { plan: offer.key });
        return (
          <Tap
            key={offer.key}
            testID={`plan-offer-${offer.key}`}
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            aria-checked={checked}
            accessibilityLabel={`${name}, ${line(offer)}`}
            onPress={() => {
              onChoose(offer.key);
            }}
            style={{
              padding: space.md,
              gap: space.xs,
              borderRadius: radius.input,
              borderWidth: 1.5,
              borderColor: checked ? colors.brand : colors.outline,
              backgroundColor: checked ? colors.brandTint : colors.surface,
            }}
          >
            <Text variant="answer">{name}</Text>
            <Text color={colors.textSecondary}>{line(offer)}</Text>
          </Tap>
        );
      })}
    </View>
  );
}
