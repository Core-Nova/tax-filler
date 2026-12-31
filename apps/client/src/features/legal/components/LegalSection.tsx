import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { View } from 'react-native';
import { SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { ACCOUNTANT_DOCUMENTS, LEGAL_DOCUMENTS, legalPath, legalTitle } from '../model/documents';

/** "Legal" on the account screen: every text, on the phone and on the web. */
export function LegalSection() {
  const { t } = useI18n();
  const colors = useColors();
  const router = useRouter();
  return (
    <View style={{ gap: space.md }} testID="legal-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('legal.account.title')}
      </Text>
      <Text>{t('legal.account.intro')}</Text>
      {[...LEGAL_DOCUMENTS, ...ACCOUNTANT_DOCUMENTS].map((document) => (
        <SecondaryButton
          key={document}
          testID={`open-legal-${document}`}
          label={t(legalTitle(document))}
          onPress={() => router.push(toHref(legalPath(document)))}
        />
      ))}
    </View>
  );
}
