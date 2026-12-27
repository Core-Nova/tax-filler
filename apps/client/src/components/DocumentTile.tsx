import { View } from 'react-native';
import type { TileState } from '../documents/types';
import { useColors } from '../providers';
import { radius, size, space, stroke } from '../theme/tokens';
import { Text, Tap } from './ui';

const ICON: Record<TileState, string> = {
  needed: '○',
  optional: '○',
  slow: '…',
  uploading: '↑',
  reading: '…',
  check: '✎',
  done: '✓',
  failed: '✕',
  manual: '✎',
  sort: '?',
  type: '✎',
  kept: '✓',
};

/**
 * One document on the documents screen. The state is always an icon plus words, never colour
 * alone, and the whole tile is one button named "<title>, <state>".
 */
export function DocumentTile({
  title,
  subtitle,
  state,
  stateLabel,
  actionable,
  highlighted,
  onPress,
  testID,
}: {
  title: string;
  subtitle?: string | undefined;
  state: TileState;
  /** The state in words, including a percentage while uploading. */
  stateLabel: string;
  actionable: boolean;
  /** The tile a fix-it card sent the person to. */
  highlighted?: boolean | undefined;
  onPress: () => void;
  testID?: string;
}) {
  const colors = useColors();
  const tone =
    state === 'done'
      ? colors.success
      : state === 'failed'
        ? colors.error
        : state === 'check' || state === 'slow' || state === 'sort' || state === 'type'
          ? colors.warning
          : colors.textSecondary;
  return (
    <Tap
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${stateLabel}`}
      accessibilityState={{
        disabled: !actionable,
        busy: state === 'uploading' || state === 'reading' || state === 'slow',
      }}
      aria-disabled={!actionable}
      aria-busy={state === 'uploading' || state === 'reading' || state === 'slow'}
      disabled={!actionable}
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
        borderWidth: highlighted ? stroke.strong : stroke.regular,
        borderColor: highlighted ? colors.brand : colors.border,
      })}
    >
      <Text variant="answer" color={tone} accessibilityRole="text">
        {ICON[state]}
      </Text>
      <View style={{ flex: 1, gap: space.xs }}>
        {/* the trailing spaces keep the visible text readable as one phrase (label in name, WCAG 2.5.3) */}
        <Text variant="answer">{`${title} `}</Text>
        {subtitle ? (
          <Text variant="caption" color={colors.textSecondary}>
            {`${subtitle} `}
          </Text>
        ) : null}
        <Text variant="label" color={tone} testID={testID ? `${testID}-state` : undefined}>
          {stateLabel}
        </Text>
      </View>
      {actionable ? (
        <Text variant="answer" color={colors.brand}>
          {'›'}
        </Text>
      ) : null}
    </Tap>
  );
}
