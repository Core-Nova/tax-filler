import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useObligationsOn } from '../hooks/useObligationsOn';

/** "My obligations" on the account screen (TX20): a short line and the way in; nothing while the flag is off. */
export function ObligationsSection() {
  const { t } = useI18n();
  const colors = useColors();
  const router = useRouter();
  if (!useObligationsOn()) return null;
  return (
    <View style={{ gap: space.md }} testID="obligations-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('obligations.title')}
      </Text>
      <Text>{t('obligations.entry.intro')}</Text>
      <SecondaryButton
        testID="account-open-obligations"
        label={t('obligations.entry.open')}
        onPress={() => {
          router.push('/obligations');
        }}
      />
    </View>
  );
}
