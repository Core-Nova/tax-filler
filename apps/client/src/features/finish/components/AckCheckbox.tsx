import { Text, Tap } from '../../../components/ui';
import { useColors } from '../../../providers';
import { size, space } from '../../../theme/tokens';

/** A tick box with its words; the checked state is announced and shown as a mark, not colour alone. */
export function AckCheckbox({
  label,
  checked,
  onToggle,
  testID,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <Tap
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      aria-checked={checked}
      onPress={onToggle}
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
