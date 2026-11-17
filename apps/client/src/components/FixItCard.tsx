import { Pressable, View } from 'react-native';
import { useColors } from '../providers';
import { radius, size, space } from '../theme/tokens';
import { Text } from './ui';

/**
 * One thing still to finish: what is missing, why, and a tap that opens the exact place. The whole
 * card is one button named "<title>. <reason>".
 */
export function FixItCard({
  title,
  reason,
  openLabel,
  onPress,
  testID,
}: {
  title: string;
  reason: string;
  openLabel: string;
  onPress: () => void;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${reason}. ${openLabel}`}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: size.answerButton,
        borderRadius: radius.card,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingHorizontal: space.lg,
        paddingVertical: space.md,
        backgroundColor: pressed ? colors.brandTint : colors.surface,
        borderWidth: 1.5,
        borderColor: colors.border,
      })}
    >
      <View style={{ flex: 1, gap: space.xs }}>
        <Text variant="answer" accessibilityRole="text">
          {title}
        </Text>
        <Text variant="body" color={colors.textSecondary}>
          {reason}
        </Text>
      </View>
      <Text variant="label" color={colors.brand}>
        {`${openLabel} ›`}
      </Text>
    </Pressable>
  );
}
