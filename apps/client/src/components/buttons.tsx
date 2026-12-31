import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useColors } from '../providers';
import { radius, size, space } from '../theme/tokens';
import { BUTTON_LABEL } from './buttonLabel';
import { ButtonSpinner, Tap, Text, type TapRef } from './ui';

/**
 * The four button variants (AF48). The hierarchy: one `primary` per area, `secondary` for rows and further actions,
 * `tertiary` (the link) for cancel and navigation, `danger` (red, outlined, never filled) for destructive actions.
 * Every button carries its variant as `data-variant` on the web, so a test can count the primaries of an area.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'danger';

/** The marker props of a variant (react-native-web writes `dataSet` as `data-*`). */
export function variantMark(variant: ButtonVariant): Record<string, unknown> {
  return { dataSet: { variant } };
}

/**
 * An area of a screen that holds at most one primary button (a form, a sheet footer, a card, a row). Rows hold none:
 * `kind="row"` areas are tested to have no primary at all. Also the unit the AF48 test counts in.
 */
export function Area({
  name,
  kind = 'area',
  children,
  testID,
}: {
  name: string;
  kind?: 'area' | 'row';
  children: ReactNode;
  testID?: string;
}) {
  const marks = { dataSet: { area: name, areaKind: kind } } as Record<string, unknown>;
  return (
    <View {...marks} {...(testID ? { testID } : {})}>
      {children}
    </View>
  );
}

/**
 * A destructive action: red outline on the surface (never filled, so never the primary). It only asks; the action
 * runs from the confirm step (`DangerAction`, `ConfirmDialog`).
 */
export function DangerButton({
  label,
  onPress,
  testID,
  disabled,
  loading,
  compact,
  accessibilityLabel,
  buttonRef,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
  loading?: boolean;
  /** The small form for the row of a list. */
  compact?: boolean;
  accessibilityLabel?: string;
  /** Lets a screen move focus back to the button (web). */
  buttonRef?: React.Ref<TapRef>;
}) {
  const colors = useColors();
  const inactive = disabled || loading;
  return (
    <Tap
      ref={buttonRef}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (loading ? label : undefined)}
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading) }}
      aria-busy={Boolean(loading)}
      disabled={inactive}
      onPress={onPress}
      {...variantMark('danger')}
      style={({ pressed }) => ({
        minHeight: compact ? size.touchTarget : size.primaryButton,
        borderRadius: radius.button,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: compact ? space.lg : space.xl,
        borderWidth: 1.5,
        borderColor: colors.error,
        backgroundColor: colors.surface,
        opacity: inactive ? 0.5 : pressed ? 0.7 : 1,
      })}
    >
      {loading ? (
        <ButtonSpinner color={colors.error} />
      ) : (
        // a11y-ok: the red label of a button, not an error message
        <Text variant={compact ? 'label' : 'answer'} color={colors.error} style={BUTTON_LABEL}>
          {label}
        </Text>
      )}
    </Tap>
  );
}
