import { View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { formatMoney } from '../../finish/model/money';
import type { ReviewCard } from '../../finish/model/types';

/**
 * "The reliefs we found": the lines of the engine's reliefs card, each with its label and amount.
 * No relief is named or worked out in the app; with no card it says none were found.
 */
export function ReliefsFound({
  card,
  currency,
}: {
  card: ReviewCard | undefined;
  currency: string;
}) {
  const colors = useColors();
  const { t, lang } = useI18n();
  return (
    <Card>
      <Text variant="title" accessibilityRole="header" aria-level={2} testID="reliefs-title">
        {t('reliefs.title')}
      </Text>
      {card ? (
        <>
          <Text color={colors.textSecondary}>{t('reliefs.body')}</Text>
          <View accessibilityRole="list" style={{ gap: space.sm }}>
            {card.lines.map((line) => (
              <View
                key={line.code}
                testID={`relief-${line.code}`}
                accessibilityRole="listitem"
                style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}
              >
                <Text style={{ flex: 1 }}>{localText(line.label, lang)}</Text>
                <Text variant="answer">{formatMoney(line.value, currency, lang)}</Text>
              </View>
            ))}
          </View>
        </>
      ) : (
        <Text color={colors.textSecondary} testID="reliefs-none">
          {t('reliefs.none')}
        </Text>
      )}
    </Card>
  );
}
