import { View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { MessageKey } from '../../../i18n/messages';
import type { GoogleNotice } from '../model/signIn';

/** The one-time result of linking Google: success or a plain reason, with a way to close it. */
export function GoogleNoticeBanner({
  value,
  onDismiss,
}: {
  value: GoogleNotice | undefined;
  onDismiss: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  if (!value) return null;
  const ok = value === 'linked';
  return (
    <View style={{ gap: space.xs }} testID="google-notice">
      <Text
        accessibilityRole="alert"
        color={ok ? colors.success : colors.error}
        testID="google-notice-text"
      >
        {t(`account.google.${value.replace('google_', '')}` as MessageKey)}
      </Text>
      <LinkButton
        testID="google-notice-close"
        label={t('account.google.close')}
        align="flex-start"
        onPress={onDismiss}
      />
    </View>
  );
}
