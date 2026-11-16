import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { MaraAvatar } from '../../guide/components/MaraAvatar';

/**
 * "Здравейте, аз съм Мара." on a new return: the big avatar, the greeting in the serif face and
 * one short line (the first question's guide line when the rule pack has one). The first
 * question follows right below, as on the opening screen of a guided check.
 */
export function GreetingHeader({ line }: { line: string }) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <View
      testID="greeting"
      style={{ gap: space.md, alignItems: 'center', paddingBottom: space.md }}
    >
      <MaraAvatar size={96} testID="greeting-avatar" />
      <Text
        variant="greeting"
        accessibilityRole="header"
        aria-level={2}
        style={{ textAlign: 'center' }}
        testID="greeting-title"
      >
        {t('guide.greeting')}
      </Text>
      <Text
        variant="body"
        color={colors.textSecondary}
        style={{ textAlign: 'center' }}
        testID="greeting-line"
      >
        {line || t('guide.greetingLine')}
      </Text>
    </View>
  );
}
