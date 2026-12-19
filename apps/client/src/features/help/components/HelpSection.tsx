import { type Href, useRouter } from 'expo-router';
import { View } from 'react-native';
import { SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';

/** "Help" on the account screen (OP08): the way to the help articles and to support; nothing while the flag is off. */
export function HelpSection() {
  const { t } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const on = useFlag('support.help_center');
  if (!on) return null;
  return (
    <View style={{ gap: space.md }} testID="help-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('help.account.title')}
      </Text>
      <Text>{t('help.account.intro')}</Text>
      <SecondaryButton
        testID="open-help"
        label={t('help.account.open')}
        onPress={() => router.push('/help' as Href)}
      />
      <SecondaryButton
        testID="open-support"
        label={t('help.account.contact')}
        onPress={() => router.push('/support' as Href)}
      />
    </View>
  );
}
