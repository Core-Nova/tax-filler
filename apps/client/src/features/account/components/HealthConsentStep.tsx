import { ActivityIndicator, View } from 'react-native';
import { Card, Screen, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';

interface HealthConsentStepProps {
  /** `screen`: a page of its own (one question per screen); `inline`: a card in a page or a form. */
  layout: 'screen' | 'inline';
  /** Someone acting for the owner: only the owner gives this consent, in person, so there is no "I agree". */
  ownerOnly: boolean;
  saving: boolean;
  /** Error code of the last failed decision. */
  error: string | undefined;
  onAgree: () => void;
  onDecline: () => void;
}

function Body({ ownerOnly, saving, error, onAgree, onDecline }: Readonly<HealthConsentStepProps>) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="health-consent">
      <Text variant="question" accessibilityRole="header" aria-level={2} testID="health-title">
        {t('healthConsent.title')}
      </Text>
      <Text testID="health-what">{t('healthConsent.what')}</Text>
      <Text testID="health-why">{t('healthConsent.why')}</Text>
      <Text color={colors.textSecondary} testID="health-withdraw">
        {t('healthConsent.withdraw')}
      </Text>
      {ownerOnly ? (
        <Text accessibilityRole="alert" testID="health-owner-only">
          {t('healthConsent.ownerOnly')}
        </Text>
      ) : null}
      {error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="health-error">
          {errorText(error)}
        </Text>
      ) : null}
      {saving ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('healthConsent.saving')} />
      ) : null}
      {/* both actions look alike and stand side by side in reading order: no nudge to agree */}
      {ownerOnly ? null : (
        <SecondaryButton
          testID="health-agree"
          label={t('healthConsent.agree')}
          disabled={saving}
          onPress={onAgree}
        />
      )}
      <SecondaryButton
        testID="health-decline"
        label={t('healthConsent.decline')}
        disabled={saving}
        onPress={onDecline}
      />
      <Text variant="caption" color={colors.textSecondary} testID="health-decline-note">
        {ownerOnly ? t('healthConsent.ownerOnlyNote') : t('healthConsent.declineNote')}
      </Text>
    </View>
  );
}

/**
 * V13: the separate, explicit step before a disability question or a disabled child (Art. 9(2)(a) GDPR). It says what is
 * asked, why and how to withdraw, and offers two equal actions: agree, or continue without (the question is then
 * answered "none" and the relief is not applied). Nothing is pre-ticked; it is never bundled with the terms.
 */
export function HealthConsentStep(props: Readonly<HealthConsentStepProps>) {
  if (props.layout === 'inline') {
    return (
      <Card>
        <Body {...props} />
      </Card>
    );
  }
  return (
    <Screen scroll>
      <Body {...props} />
    </Screen>
  );
}
