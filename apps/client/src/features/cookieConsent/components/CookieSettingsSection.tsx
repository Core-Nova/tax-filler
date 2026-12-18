import { View } from 'react-native';
import { SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useConsentActive } from '../hooks/useCookieConsent';
import { openCookieSettings } from '../model/consentStore';

/** "Cookies" on the Account screen: the way to reopen the settings. Absent while the switch is off and on phones. */
export function CookieSettingsSection() {
  const { t } = useI18n();
  const colors = useColors();
  if (!useConsentActive()) return null;
  return (
    <View style={{ gap: space.md }} testID="cookie-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('cookies.account.title')}
      </Text>
      <Text>{t('cookies.account.body')}</Text>
      <SecondaryButton
        testID="cookie-account-open"
        label={t('cookies.footer')}
        onPress={openCookieSettings}
      />
    </View>
  );
}
