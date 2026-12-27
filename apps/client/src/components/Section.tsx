import { View } from 'react-native';
import { useColors } from '../providers';
import { space } from '../theme/tokens';
import { Text } from './ui';

/** A titled part of a page with one line about it; the title is a second-level heading. */
export function Section({
  title,
  intro,
  children,
  testID,
}: Readonly<{ title: string; intro?: string; children: React.ReactNode; testID: string }>) {
  const colors = useColors();
  return (
    <View testID={testID} style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {title}
        </Text>
        {intro ? <Text color={colors.textSecondary}>{intro}</Text> : null}
      </View>
      {children}
    </View>
  );
}
