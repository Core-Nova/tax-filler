import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { AckCheckbox } from '../../finish/components/AckCheckbox';
import { type PurchaseConsentValue, consentIsComplete } from '../model/plans';
import '../../../i18n/planCatalog';

/**
 * The two unticked boxes of a plan purchase (ЗЗП чл. 50, 55, 57 [verify]): the express request that the service start
 * before the withdrawal period ends, and the acknowledgement of what that means for the right of withdrawal. Both or
 * neither; the purchase body is `purchaseBody(planKey, value)`, which is `null` while only one is ticked. Built for the
 * checkout screen, which does not exist yet; the versions of the texts are in `model/texts.ts`.
 */
export function PurchaseConsent({
  value,
  onChange,
}: Readonly<{
  value: PurchaseConsentValue;
  onChange: (next: PurchaseConsentValue) => void;
}>) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View
      style={{ gap: space.sm }}
      role="group"
      aria-label={t('plans.consent.title')}
      testID="purchase-consent"
    >
      <Text variant="label" accessibilityRole="header">
        {t('plans.consent.title')}
      </Text>
      <Text color={colors.textSecondary}>{t('plans.consent.intro')}</Text>
      <AckCheckbox
        testID="consent-request"
        label={t('plans.consent.request')}
        checked={value.request}
        onToggle={() => {
          onChange({ ...value, request: !value.request });
        }}
      />
      <AckCheckbox
        testID="consent-acknowledgement"
        label={t('plans.consent.acknowledgement')}
        checked={value.acknowledgement}
        onToggle={() => {
          onChange({ ...value, acknowledgement: !value.acknowledgement });
        }}
      />
      {consentIsComplete(value) ? null : (
        <Text aria-live="polite" color={colors.error} testID="consent-mixed">
          {t('plans.consent.mixed')}
        </Text>
      )}
    </View>
  );
}
