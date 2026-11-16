import { Pressable, View } from 'react-native';
import { useColors } from '../providers';
import { space } from '../theme/tokens';
import { tileAppearance } from './answerTileStyle';
import { Text } from './ui';

/**
 * A full-width answer. The label is centred; a selected tile also shows a tick at the right,
 * so selection is never colour alone. `multi` tiles behave as checkboxes: an empty ring at the
 * right when off, a tick when on.
 */
export function AnswerTile({
  label,
  onPress,
  selected,
  multi,
  disabled,
  accessibilityLabel,
  testID,
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  multi?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const colors = useColors();
  const on = Boolean(selected);
  return (
    <Pressable
      testID={testID}
      disabled={disabled}
      accessibilityRole={multi ? 'checkbox' : 'button'}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={
        multi
          ? { checked: on, disabled: Boolean(disabled) }
          : { selected: on, disabled: Boolean(disabled) }
      }
      // react-native-web reads the aria-* props; accessibilityState alone left the state unannounced
      {...(multi ? { 'aria-checked': on } : { 'aria-selected': on })}
      onPress={onPress}
      style={(s) =>
        ({
          ...tileAppearance(
            {
              selected: on,
              pressed: s.pressed,
              hovered: Boolean((s as { hovered?: boolean }).hovered),
              disabled,
            },
            colors,
          ),
          justifyContent: 'center',
        }) as never
      }
    >
      <View style={{ paddingHorizontal: space.xxxl, paddingVertical: space.md }}>
        <Text variant="tile" style={{ textAlign: 'center' }}>
          {label}
        </Text>
      </View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          right: space.lg,
          top: 0,
          bottom: 0,
          justifyContent: 'center',
        }}
      >
        {on ? (
          <Text variant="answer" color={colors.brand} testID="tile-tick">
            {'✓'}
          </Text>
        ) : multi ? (
          <View
            testID="tile-ring"
            style={{
              width: 22,
              height: 22,
              borderRadius: 11,
              borderWidth: 2,
              borderColor: colors.outline,
            }}
          />
        ) : null}
      </View>
    </Pressable>
  );
}
