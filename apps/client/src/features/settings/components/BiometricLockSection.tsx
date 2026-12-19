import { View } from 'react-native';
import { AnswerTile } from '../../../components/AnswerTile';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useAppLock } from '../../appLock/AppLockProvider';

/**
 * "Lock the app": on or off. Shown only on a phone with the flag on. Switching on first asks for the biometric check,
 * so the choice cannot be made by someone who only holds the unlocked phone without a finger or code.
 */
export function BiometricLockSection() {
  const { t } = useI18n();
  const colors = useColors();
  const { offered, on, setOn, enable } = useAppLock();
  if (!offered) return null;
  return (
    <View style={{ gap: space.md }} testID="biometric-lock-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('lock.setting.title')}
      </Text>
      <Text>{t('lock.setting.body')}</Text>
      <View
        style={{ gap: space.sm }}
        accessibilityRole="radiogroup"
        accessibilityLabel={t('lock.setting.title')}
      >
        <AnswerTile
          testID="lock-on"
          label={t('lock.setting.on')}
          selected={on}
          onPress={() => void enable()}
        />
        <AnswerTile
          testID="lock-off"
          label={t('lock.setting.off')}
          selected={!on}
          onPress={() => setOn(false)}
        />
      </View>
    </View>
  );
}
