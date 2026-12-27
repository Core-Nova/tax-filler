import { View } from 'react-native';
import { useColors } from '../providers';
import { radius, space } from '../theme/tokens';
import { Text } from './ui';

/** A small chip that says a state in words, for example "Check with an accountant". */
export function Mark({
  label,
  tone,
  testID,
}: Readonly<{ label: string; tone: 'warning' | 'quiet'; testID?: string }>) {
  const colors = useColors();
  const warning = tone === 'warning';
  return (
    <View
      {...(testID ? { testID } : {})}
      style={{
        alignSelf: 'flex-start',
        paddingHorizontal: space.sm,
        paddingVertical: space.xs,
        borderRadius: radius.pill,
        backgroundColor: warning ? colors.goodNewsTint : colors.surfaceMuted,
      }}
    >
      <Text variant="caption" color={warning ? colors.warning : colors.textSecondary}>
        {label}
      </Text>
    </View>
  );
}
