import { Screen, LinkButton, Text } from '../../../components/ui';
import { useI18n } from '../../../providers';
import { PhoneSection, type PhoneSectionProps } from './PhoneSection';
import { TextSettingsSection, type TextSettingsSectionProps } from './TextSettingsSection';

export interface PhoneViewProps {
  phone: PhoneSectionProps;
  texts: TextSettingsSectionProps;
  onBack: () => void;
}

/** The phone number, Viber and "Stop texts" on one screen (AF21); separate from the route so a test can render it. */
export function PhoneView({ phone, texts, onBack }: PhoneViewProps) {
  const { t } = useI18n();
  return (
    <Screen
      scroll
      footer={<LinkButton testID="phone-back" label={t('phone.back')} onPress={onBack} />}
    >
      <Text variant="question" accessibilityRole="header" testID="phone-title">
        {t('phone.entry.title')}
      </Text>
      <PhoneSection {...phone} />
      <TextSettingsSection {...texts} />
    </Screen>
  );
}
