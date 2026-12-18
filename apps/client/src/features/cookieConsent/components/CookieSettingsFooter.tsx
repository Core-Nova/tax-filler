import { Platform, View } from 'react-native';
import { LinkButton } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space, stroke } from '../../../theme/tokens';
import { useConsentActive } from '../hooks/useCookieConsent';
import { openCookieSettings } from '../model/consentStore';

/** The `id` of the footer link; after a choice, focus goes back to it so keyboard users keep their place. */
export const COOKIE_LINK_ID = 'cookie-settings-link';

export function focusCookieSettingsLink(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  document.getElementById(COOKIE_LINK_ID)?.focus();
}

/**
 * The web footer link "Cookie settings": reopens the settings panel so a choice can be changed or withdrawn as easily
 * as it was given. Only with flag `cookies.consent_banner` on, in a browser. V08 puts its own footer on the page; this
 * link then moves into it.
 */
export function CookieSettingsFooter() {
  const colors = useColors();
  const { t } = useI18n();
  if (!useConsentActive()) return null;
  return (
    <View
      testID="cookie-footer"
      role="contentinfo"
      style={{
        borderTopWidth: stroke.hairline,
        borderTopColor: colors.border,
        paddingHorizontal: space.lg,
        alignItems: 'flex-start',
      }}
    >
      <LinkButton
        testID="cookie-footer-link"
        nativeID={COOKIE_LINK_ID}
        label={t('cookies.footer')}
        onPress={openCookieSettings}
        align="flex-start"
      />
    </View>
  );
}
