import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { View } from 'react-native';
import { LinkButton } from '../../../components/ui';
import { useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { legalPath } from '../model/documents';

/**
 * Links to the current terms of service and privacy notice, shown above the tick box and the button of the sign-up
 * screen (V15, ЗЕТ чл. 8-10). They push the public legal page, so the typed input stays on the screen below it.
 */
export function LegalReadLinks() {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <View
      accessibilityRole="navigation"
      aria-label={t('signUp.readLabel')}
      testID="sign-up-legal-links"
      style={{ gap: space.xs }}
    >
      <LinkButton
        testID="sign-up-terms-link"
        align="flex-start"
        label={t('signUp.readTerms')}
        onPress={() => {
          router.push(toHref(legalPath('terms')));
        }}
      />
      <LinkButton
        testID="sign-up-privacy-link"
        align="flex-start"
        label={t('signUp.readPrivacy')}
        onPress={() => {
          router.push(toHref(legalPath('privacy')));
        }}
      />
    </View>
  );
}
