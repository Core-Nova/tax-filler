import { View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { ProvisionalAmount } from '../model/reliefs';
import { EstimateBanner } from './EstimateBanner';

/**
 * Right column on desktops: the running result first, then the help for the question in focus.
 * It is not a live region: the amount changes after answers and must not interrupt a screen reader.
 */
export function SidePanel({
  estimate,
  currency,
  loaded,
  help,
}: {
  estimate: ProvisionalAmount | null;
  currency: string;
  loaded: boolean;
  help: string;
}) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <View
      role="complementary"
      aria-label={t('frame.panel')}
      testID="side-panel"
      style={{ gap: space.lg }}
    >
      {estimate ? (
        <EstimateBanner estimate={estimate} currency={currency} />
      ) : loaded ? (
        <Card>
          <Text variant="caption" color={colors.textSecondary} testID="panel-no-estimate">
            {t('frame.noEstimate')}
          </Text>
        </Card>
      ) : null}
      {help ? (
        <Card>
          <View style={{ gap: space.sm }} testID="panel-help">
            <Text variant="label" accessibilityRole="header" aria-level={2}>
              {t('frame.helpTitle')}
            </Text>
            <Text testID="panel-help-text">{help}</Text>
          </View>
        </Card>
      ) : null}
    </View>
  );
}
