import { useEffect } from 'react';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { subscribeConnection } from '../../questionnaire/api/connectivity';
import { setOnline, useOnline } from '../model/connectionStore';

/**
 * Mounted once in the root layout, above every screen. Shows "No connection" while the device or the
 * last request says the server is out of reach, and says that answers are kept. It is a polite live
 * region that is always in the page, so the change is announced without moving focus; the state is
 * words and a mark, never colour alone. It takes no tap: nothing on it needs a decision.
 */
export function ConnectionBanner() {
  const colors = useColors();
  const { t } = useI18n();
  const online = useOnline();
  useEffect(() => subscribeConnection(setOnline), []);

  return (
    <View
      testID="connection-banner"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      aria-live="polite"
    >
      {online ? null : (
        <View
          style={{
            backgroundColor: colors.surface,
            borderBottomColor: colors.warning,
            borderBottomWidth: 2,
            paddingVertical: space.sm,
            paddingHorizontal: space.lg,
          }}
        >
          <Text variant="caption" color={colors.text} testID="connection-text">
            {`⚠ ${t('connection.offline')}. ${t('connection.kept')}`}
          </Text>
        </View>
      )}
    </View>
  );
}
