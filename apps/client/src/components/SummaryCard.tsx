import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useColors } from '../providers';
import { radius, space } from '../theme/tokens';
import { Text } from './ui';

/** A titled group of lines on the review screen; the title is a heading for screen readers. */
export function SummaryCard({
  title,
  children,
  testID,
}: {
  title: string;
  children: ReactNode;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <View
      testID={testID}
      style={{
        backgroundColor: colors.surface,
        borderRadius: radius.card,
        borderWidth: 1.5,
        borderColor: colors.border,
        padding: space.lg,
        gap: space.md,
      }}
    >
      <Text variant="title" accessibilityRole="header" aria-level={2}>
        {title}
      </Text>
      {children}
    </View>
  );
}
