import { View } from 'react-native';
import { Tap, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';

/** The Updates opener in the wide frame's top bar, with the unread count; the count is spoken in its label. */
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
      accessibilityLabel={
        count > 0
          ? copyOf('firm.updates.openCount', { n: String(count) })
          : copyOf('firm.updates.open')
      }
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
          style={{
            minWidth: 24,
            paddingHorizontal: space.sm,
            borderRadius: radius.pill,
            backgroundColor: colors.brandTint,
            alignItems: 'center',
          }}
        >
          <Text variant="caption" color={colors.brand} aria-hidden>
            {String(count)}
          </Text>
        </View>
      ) : null}
    </Tap>
  );
}
