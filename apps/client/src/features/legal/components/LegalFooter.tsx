import { type Href, useRouter } from 'expo-router';
import { View } from 'react-native';
import { Tap, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { CookieSettingsLink } from '../../cookieConsent';
import { space } from '../../../theme/tokens';
import { LEGAL_DOCUMENTS, type LegalDocumentKey, legalPath } from '../model/documents';

const FOOTER_LABEL = {
  terms: 'legal.terms',
  privacy: 'legal.privacy',
  cookies: 'legal.footer.cookies',
} as const;

/** The web app's footer: the three legal texts, on every page and signed out too. The phone has none (`.native.tsx`). */
export function LegalFooter() {
  const { t } = useI18n();
  const colors = useColors();
  const router = useRouter();
  return (
    <View
      accessibilityRole="navigation"
      aria-label={t('legal.footer.label')}
      testID="legal-footer"
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: space.lg,
        paddingVertical: space.sm,
        borderTopWidth: 1,
        borderTopColor: colors.border,
        backgroundColor: colors.background,
      }}
    >
      {LEGAL_DOCUMENTS.map((document: LegalDocumentKey) => (
        <Tap
          key={document}
          testID={`legal-footer-${document}`}
          accessibilityRole="link"
          onPress={() => router.push(legalPath(document) as Href)}
        >
          <Text variant="caption" color={colors.textSecondary}>
            {t(FOOTER_LABEL[document])}
          </Text>
        </Tap>
      ))}
      <CookieSettingsLink />
    </View>
  );
}
