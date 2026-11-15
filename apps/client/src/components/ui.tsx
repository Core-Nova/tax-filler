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
  testID?: string;
}) {
  const colors = useColors();
  return (
    <RNText {...rest} style={[type[variant], { color: color ?? colors.text }, style]}>
      {children}
    </RNText>
  );
}

/** Page frame: safe areas, side padding, and a centred column on wide screens. */
export function Screen({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const column = width >= breakpoints.tablet ? size.phoneColumn : undefined;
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
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
}) {
  const colors = useColors();
  const inactive = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading) }}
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

/** A full-width choice. Brand colour appears only when it is selected. */
export function AnswerButton({
  label,
  onPress,
  selected,
  testID,
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: size.answerButton,
        borderRadius: radius.card,
        justifyContent: 'center',
        paddingHorizontal: space.lg,
        backgroundColor: selected || pressed ? colors.brandTint : colors.surface,
        borderWidth: selected ? 2 : 1.5,
        borderColor: selected ? colors.brand : colors.outline,
      })}
    >
      <Text variant="answer">{label}</Text>
    </Pressable>
  );
}

/** Text that acts as a link; keeps a full-size touch target. */
export function LinkButton({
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
      accessibilityRole="link"
      onPress={onPress}
      style={{ minHeight: size.touchTarget, justifyContent: 'center', alignItems: 'center' }}
    >
      <Text variant="label" color={colors.brand}>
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
