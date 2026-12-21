import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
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

/**
 * The three legal texts and the cookie settings as one row of links: the web footer (`LegalFooter`) on a wide screen, the
 * More views of the firm and the portal on a phone (MB14), where a footer under the tab bar took 120 px of every screen.
 */
export function LegalLinks() {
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
          onPress={() => {
            router.push(toHref(legalPath(document)));
          }}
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
