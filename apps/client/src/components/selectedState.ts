/**
 * The "selected" state of a tab, option or chip for both worlds: native reads `accessibilityState`, react-native-web 0.21
 * outputs no aria-selected from it, so the aria prop is set next to it (the same reason AnswerTile sets aria-checked).
 * Spread it into the pressable; the role stays with the caller (tab or option fit aria-selected).
 */
export function selectedProps(selected: boolean, disabled?: boolean) {
  return {
    accessibilityState: { selected, disabled: Boolean(disabled) },
    'aria-selected': selected,
  } as const;
}
