import { View } from 'react-native';
import { Tap, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';

/**
 * The Updates opener in the wide frame's top bar, with the unread count. The button has no label of its own: its name is
 * its content, the title and the badge spoken as "{n} new", so the name contains the visible text (WCAG 2.5.3).
 */
export function UpdatesButton({
  unread,
  open,
  onPress,
}: {
  /** Unread notices, or null when they could not be read (no count is shown, never a zero). */
  unread: number | null;
  open: boolean;
  onPress: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const count = unread && unread > 0 ? unread : 0;
  return (
    <Tap
      testID="updates-open"
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        justifyContent: 'center',
        paddingHorizontal: space.md,
      }}
    >
      <Text variant="label" color={colors.brand}>
        {copyOf('firm.updates.open')}
      </Text>
      {count > 0 ? (
        <View
          testID="updates-unread"
          accessibilityLabel={copyOf('firm.updates.newCount', { n: String(count) })}
          style={{
            minWidth: 24,
            paddingHorizontal: space.sm,
            borderRadius: radius.pill,
            backgroundColor: colors.brandTint,
            alignItems: 'center',
          }}
        >
          <Text variant="caption" color={colors.brand}>
            {String(count)}
          </Text>
        </View>
      ) : null}
    </Tap>
  );
}
