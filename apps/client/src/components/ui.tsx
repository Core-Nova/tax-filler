import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text as RNText,
  TextInput,
  type TextInputProps,
  type TextStyle,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useColors } from '../providers';
import { type TypeVariant, breakpoints, radius, size, space, type } from '../theme/tokens';

export function Text({
  variant = 'body',
  color,
  style,
  children,
  ...rest
}: {
  variant?: TypeVariant;
  color?: string;
  style?: TextStyle;
  children: ReactNode;
  accessibilityRole?: 'header' | 'text' | 'alert';
  /** Heading level on web (1 by default for a header); a greeting is level 2. */
  'aria-level'?: number;
  testID?: string;
  nativeID?: string;
}) {
  const colors = useColors();
  return (
    <RNText {...rest} style={[type[variant], { color: color ?? colors.text }, style]}>
      {children}
    </RNText>
  );
}

/** Page frame: safe areas, side padding, and a centred column on wide screens. */
export function Screen({
  children,
  footer,
  wide,
}: {
  children: ReactNode;
  footer?: ReactNode;
  /** A two-column desktop page: lifts the phone column limit. */
  wide?: boolean;
}) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const column = wide
    ? size.wideColumn
    : width >= breakpoints.tablet
      ? size.phoneColumn
      : undefined;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <View
        style={{
          flex: 1,
          width: '100%',
          maxWidth: column,
          alignSelf: 'center',
          paddingHorizontal: size.screenPadding,
          paddingTop: space.xl,
          paddingBottom: space.lg,
        }}
      >
        <View style={{ flex: 1, gap: space.lg }}>{children}</View>
        {footer ? <View style={{ gap: space.md, paddingTop: space.lg }}>{footer}</View> : null}
      </View>
    </SafeAreaView>
  );
}

/** The one way forward on a screen: a pill in the brand colour, pinned to the bottom. */
export function PrimaryButton({
  label,
  onPress,
  disabled,
  loading,
  testID,
  hint,
  describedBy,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
  /** Spoken after the name, for example why the button is disabled. */
  hint?: string | undefined;
  /** `nativeID` of a visible or visually hidden text that explains the button (web: aria-describedby). */
  describedBy?: string | undefined;
}) {
  const colors = useColors();
  const inactive = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading) }}
      accessibilityHint={hint}
      aria-describedby={describedBy}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: size.primaryButton,
        borderRadius: radius.pill,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: space.xl,
        backgroundColor: pressed ? colors.brandPressed : colors.brand,
        opacity: inactive ? 0.5 : 1,
      })}
    >
      {loading ? (
        <ActivityIndicator color={colors.onBrand} />
      ) : (
        <Text variant="answer" color={colors.onBrand}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** Text that acts as a link; keeps a full-size touch target. */
export function LinkButton({
  label,
  onPress,
  testID,
  accessibilityLabel,
  color,
  align = 'center',
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  /** When the visible text carries decoration (a chevron) the spoken name stays plain. */
  accessibilityLabel?: string;
  color?: string;
  align?: 'center' | 'flex-start' | 'flex-end';
}) {
  const colors = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={{ minHeight: size.touchTarget, justifyContent: 'center', alignItems: align }}
    >
      <Text variant="label" color={color ?? colors.brand}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Field({
  label,
  hint,
  error,
  testID,
  ...input
}: {
  label: string;
  hint?: string;
  error?: string;
  testID?: string;
} & TextInputProps) {
  const colors = useColors();
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="label" color={colors.textSecondary}>
        {label}
      </Text>
      <TextInput
        {...input}
        testID={testID}
        accessibilityLabel={label}
        placeholderTextColor={colors.textSecondary}
        style={[
          type.body,
          {
            minHeight: size.input,
            borderRadius: radius.input,
            borderWidth: 1.5,
            borderColor: error ? colors.error : colors.outline,
            backgroundColor: colors.surface,
            color: colors.text,
            paddingHorizontal: space.lg,
          },
        ]}
      />
      {error ? (
        <Text variant="caption" color={colors.error} accessibilityRole="alert" testID="field-error">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" color={colors.textSecondary}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  const colors = useColors();
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: radius.card,
        borderWidth: 1.5,
        borderColor: colors.border,
        padding: space.lg,
        gap: space.sm,
      }}
    >
      {children}
    </View>
  );
}

/** A second action on a screen: outlined, so the primary button stays the only filled one. */
export function SecondaryButton({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: size.primaryButton,
        borderRadius: radius.pill,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: space.xl,
        borderWidth: 1.5,
        borderColor: colors.brand,
        backgroundColor: pressed ? colors.brandTint : colors.surface,
      })}
    >
      <Text variant="answer" color={colors.brand}>
        {label}
      </Text>
    </Pressable>
  );
}
