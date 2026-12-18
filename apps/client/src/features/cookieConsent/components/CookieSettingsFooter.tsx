import { Platform } from 'react-native';
import { LinkButton } from '../../../components/ui';
import { useI18n } from '../../../providers';
import { useConsentActive } from '../hooks/useCookieConsent';
import { openCookieSettings } from '../model/consentStore';

/** The `id` of the footer link; after a choice, focus goes back to it so keyboard users keep their place. */
export const COOKIE_LINK_ID = 'cookie-settings-link';

export function focusCookieSettingsLink(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  document.getElementById(COOKIE_LINK_ID)?.focus();
}

/**
 * The link "Cookie settings" in the web legal footer (`LegalFooter`): reopens the settings panel so a choice can be
 * changed or withdrawn as easily as it was given. Only with flag `cookies.consent_banner` on, in a browser.
 */
export function CookieSettingsLink() {
  const { t } = useI18n();
  if (!useConsentActive()) return null;
  return (
    <LinkButton
      testID="cookie-footer-link"
      nativeID={COOKIE_LINK_ID}
      label={t('cookies.footer')}
      onPress={openCookieSettings}
    />
  );
}
