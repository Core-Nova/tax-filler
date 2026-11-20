import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { formatMoney } from '../../finish/model/money';
import type { ProvisionalAmount } from '../model/reliefs';

/**
 * The provisional amount, for orientation only: labelled "Provisional" in words, the amount as
 * the engine's decimal string in the case currency, and a line that it will change. Display only.
 */
export function EstimateBanner({
  estimate,
  currency,
}: {
  estimate: ProvisionalAmount;
  currency: string;
}) {
  const colors = useColors();
  const { t, lang } = useI18n();
  const words =
    estimate.kind === 'refund'
      ? t('review.refund')
      : estimate.kind === 'pay'
        ? t('review.pay')
        : t('review.zero');
  return (
    <View
      testID="estimate-banner"
      accessibilityRole="summary"
      style={{
        alignSelf: 'stretch',
        backgroundColor: colors.goodNewsTint,
        borderRadius: radius.card,
        borderWidth: 1.5,
        borderColor: colors.border,
        padding: space.lg,
        gap: space.xs,
      }}
    >
      <Text variant="label" color={colors.textSecondary} testID="estimate-label">
        {t('estimate.title')}
      </Text>
      {estimate.kind === 'zero' ? (
        <Text variant="answer" testID="estimate-words">
          {words}
        </Text>
      ) : (
        <>
          <Text variant="amountLarge" testID="estimate-amount">
            {formatMoney(estimate.amount, currency, lang)}
          </Text>
          <Text variant="answer" testID="estimate-words">
            {words}
          </Text>
        </>
      )}
      <Text variant="caption" color={colors.textSecondary}>
        {t('estimate.note')}
      </Text>
    </View>
  );
}
