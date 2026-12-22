import { Platform, type NativeSyntheticEvent } from 'react-native';
import { Text, Tap } from '../../../components/ui';
import { useColors } from '../../../providers';
import { size, space } from '../../../theme/tokens';

/**
 * Space on the focused box (web). The ARIA check box pattern ticks on Space; react-native-web's pressable answers to Enter
 * only for a role other than button, and a div gets no click from the browser. The key is taken here (default prevented,
 * so the page does not scroll) and acts once per press: a held key repeats and does nothing.
 */
function spaceToggles(onToggle: () => void) {
  if (Platform.OS !== 'web') return undefined;
  return (event: NativeSyntheticEvent<unknown>) => {
    const e = event as unknown as KeyboardEvent; // react-native-web hands over the DOM event
    if (e.key !== ' ' || e.ctrlKey || e.altKey || e.metaKey || e.target !== e.currentTarget) return;
    e.preventDefault();
    if (!e.repeat) onToggle();
  };
}

/** A tick box with its words; the checked state is announced and shown as a mark, not colour alone. */
export function AckCheckbox({
  label,
  checked,
  onToggle,
  testID,
}: Readonly<{
  label: string;
  checked: boolean;
  onToggle: () => void;
  testID?: string;
}>) {
  const colors = useColors();
  return (
    <Tap
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      aria-checked={checked}
      onPress={onToggle}
      onKeyDown={spaceToggles(onToggle)}
      style={{
        minHeight: size.touchTarget,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
      }}
    >
      {/* a11y-ok: the tick glyph, not a heading; the row is the checkbox */}
      <Text variant="title" color={checked ? colors.brand : colors.textSecondary}>
        {checked ? '☑' : '☐'}
      </Text>
      <Text variant="answer">{label}</Text>
    </Tap>
  );
}
