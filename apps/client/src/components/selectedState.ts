/** Roles for which ARIA allows aria-selected. */
const SELECTABLE_ROLES = ['tab', 'option', 'row', 'gridcell'] as const;

export type SelectedRole = 'tab' | 'option' | 'row' | 'gridcell' | 'button' | 'link';

/**
 * The "selected" state of a tab, option or chip for both worlds: native reads `accessibilityState`, react-native-web 0.21
 * outputs no ARIA state from it, so the aria prop is set next to it. Which prop is allowed depends on the role:
 * aria-selected only on tab, option, row and gridcell; a toggle button says aria-pressed; a link says nothing here
 * (the caller sets aria-current). Pass the role the pressable has.
 */
export function selectedProps(selected: boolean, disabled?: boolean, role: SelectedRole = 'tab') {
  const state = { selected, disabled: Boolean(disabled) };
  if ((SELECTABLE_ROLES as readonly string[]).includes(role)) {
    return { accessibilityState: state, 'aria-selected': selected } as const;
  }
  if (role === 'button') return { accessibilityState: state, 'aria-pressed': selected } as const;
  return { accessibilityState: state } as const;
}
