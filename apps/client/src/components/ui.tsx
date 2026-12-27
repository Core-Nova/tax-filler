import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  type PressableProps,
  ScrollView,
  type StyleProp,
  type ViewStyle,
  Text as RNText,
  TextInput,
  type TextInputProps,
  type TextStyle,
  View,
} from 'react-native';
import { useEffect } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BUTTON_LABEL } from './buttonLabel';
import { useContentWidth } from './contentWidth';
import { useColors } from '../providers';
import {
  type TypeVariant,
  breakpoints,
  radius,
  size,
  space,
  stroke,
  tileShadow,
  type,
} from '../theme/tokens';

/** `data-variant` of the shared buttons (AF48; see components/buttons.tsx): tests count the primaries of an area. */
const MARK_PRIMARY = { dataSet: { variant: 'primary' } } as Record<string, unknown>;
const MARK_SECONDARY = { dataSet: { variant: 'secondary' } } as Record<string, unknown>;
const MARK_TERTIARY = { dataSet: { variant: 'tertiary' } } as Record<string, unknown>;

/** The variants of a page title: a header in one of them is the page's h1 unless it says otherwise. */
const PAGE_TITLE_VARIANTS: readonly TypeVariant[] = [
  'title',
  'question',
  'questionLarge',
  'greeting',
];

/**
 * Heading level on web for a header without an explicit `aria-level` (AF47): a page title variant is the h1, every
 * smaller one (a panel's label or answer text) is an h2. react-native-web would make every header an h1.
 */
export function headingLevel(variant: TypeVariant, level: number | undefined): number {
  return level ?? (PAGE_TITLE_VARIANTS.includes(variant) ? 1 : 2);
}

/** `aria-level` for a header (none for an h1, which is what react-native-web draws by default), nothing otherwise. */
function headingLevelProps(
  variant: TypeVariant,
  role: string | undefined,
  level: number | undefined,
) {
  if (role !== 'header') return {};
  const resolved = headingLevel(variant, level);
  return resolved === 1 ? {} : { 'aria-level': resolved };
}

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
  /** Announces changes of this text (a status or a result) without moving focus; web: aria-live. */
  'aria-live'?: 'polite' | 'assertive' | 'off';
  /** Heading level on web (1 by default for a header); a greeting is level 2. */
  'aria-level'?: number;
  testID?: string;
  nativeID?: string;
}) {
  const colors = useColors();
  const level = headingLevelProps(variant, rest.accessibilityRole, rest['aria-level']);
  return (
    <RNText {...rest} {...level} style={[type[variant], { color: color ?? colors.text }, style]}>
      {children}
    </RNText>
  );
}

/** Style that gives any tap target the minimum hit area (`size.minTapTarget`, 44 pt). */
export const minTap = { minHeight: size.minTapTarget, minWidth: size.minTapTarget } as const;

/**
 * The one pressable of the app: same as `Pressable`, but its box is never smaller than the
 * minimum tap target. Features import this, never `Pressable` (lint rule, eslint.config.mjs).
 */
/** What a ref to a `Tap` points at. */
export type TapRef = React.ComponentRef<typeof Pressable>;

/**
 * Enter on a focused link (web, AF47). A `role="link"` that is not a real anchor gets no click from the browser on Enter,
 * and react-native-web leaves it to that click, so the key would do nothing; buttons are real `<button>`s and need none.
 */
function enterOnLink(props: PressableProps): PressableProps['onKeyDown'] {
  const isLink = props.accessibilityRole === 'link' || props.role === 'link';
  if (!isLink || Platform.OS !== 'web' || !props.onPress) return undefined;
  const { onPress, disabled } = props;
  return (event) => {
    const e = event as unknown as KeyboardEvent; // react-native-web hands over the DOM event
    if (e.key !== 'Enter' || e.repeat || disabled || e.target !== e.currentTarget) return;
    e.preventDefault();
    onPress(event as unknown as Parameters<NonNullable<PressableProps['onPress']>>[0]);
  };
}

export function Tap({ style, ...rest }: PressableProps & { ref?: React.Ref<TapRef> }) {
  const onKeyDown = enterOnLink(rest);
  return (
    <Pressable
      {...rest}
      {...(onKeyDown ? { onKeyDown } : {})}
      style={(state) => [minTap, typeof style === 'function' ? style(state) : style]}
    />
  );
}

/**
 * Handles the Android hardware back button and the web/desktop equivalent while mounted.
 * `handler` returns true when it consumed the event; false lets the navigator go back.
 */
export function useHardwareBack(handler: (() => boolean) | undefined): void {
  useEffect(() => {
    if (!handler || Platform.OS === 'web') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', handler);
    return () => subscription.remove();
  }, [handler]);
}

/**
 * Width cap of a page: none on a phone; from the tablet width the phone column, or the tablet column for a `wide` page
 * (boards, lists, the firm screens); the wide column from the desktop width for a `wide` page.
 */
export function screenColumn(width: number, wide: boolean | undefined): number | undefined {
  if (width < breakpoints.tablet) return undefined;
  if (!wide) return size.phoneColumn;
  return width >= breakpoints.desktop ? size.wideColumn : size.tabletColumn;
}

/**
 * Page frame: safe areas, side padding, a centred column on wide screens, and a keyboard that
 * pushes the content up. `scroll` lets a long form scroll under the keyboard; `onBack` takes
 * over the hardware back button (return true when handled).
 */
export function Screen({
  children,
  footer,
  wide,
  scroll,
  onBack,
}: {
  children: ReactNode;
  footer?: ReactNode;
  /** A two-column desktop page: lifts the phone column limit. */
  wide?: boolean;
  /** The body scrolls (forms); taps on buttons still work while the keyboard is open. */
  scroll?: boolean;
  onBack?: () => boolean;
}) {
  useHardwareBack(onBack);
  const colors = useColors();
  const width = useContentWidth();
  const column = screenColumn(width, wide);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView
        testID="screen-keyboard-avoiding"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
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
          <ScreenBody scroll={scroll}>{children}</ScreenBody>
          {footer ? <View style={{ gap: space.md, paddingTop: space.lg }}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const bodyStyle: StyleProp<ViewStyle> = { gap: space.lg };

function ScreenBody({ scroll, children }: { scroll?: boolean | undefined; children: ReactNode }) {
  if (!scroll) return <View style={[{ flex: 1 }, bodyStyle]}>{children}</View>;
  return (
    <ScrollView
      testID="screen-scroll"
      style={{ flex: 1 }}
      contentContainerStyle={bodyStyle}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {children}
    </ScrollView>
  );
}

/**
 * The spinner inside a loading button. Decorative: the button keeps its own name (its label) and says `busy`, so the
 * spinner is hidden from assistive technology on the web (aria-hidden) and on iOS and Android.
 */
export function ButtonSpinner({ color }: Readonly<{ color: string }>) {
  return (
    <ActivityIndicator
      color={color}
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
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
    <Tap
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={loading ? label : undefined}
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading) }}
      aria-busy={Boolean(loading)}
      accessibilityHint={hint}
      aria-describedby={describedBy}
      disabled={inactive}
      onPress={onPress}
      {...MARK_PRIMARY}
      style={({ pressed }) => ({
        minHeight: size.primaryButton,
        borderRadius: radius.button,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: space.xl,
        backgroundColor: pressed ? colors.brandPressed : colors.brand,
        opacity: inactive ? 0.5 : 1,
      })}
    >
      {loading ? (
        <ButtonSpinner color={colors.onBrand} />
      ) : (
        <Text variant="answer" color={colors.onBrand} style={BUTTON_LABEL}>
          {label}
        </Text>
      )}
    </Tap>
  );
}

/** Text that acts as a link; keeps a full-size touch target. */
export function LinkButton({
  label,
  onPress,
  testID,
  nativeID,
  accessibilityLabel,
  color,
  align = 'center',
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  /** The element id on the web (a place to send focus back to). */
  nativeID?: string;
  /** When the visible text carries decoration (a chevron) the spoken name stays plain. */
  accessibilityLabel?: string;
  color?: string;
  align?: 'center' | 'flex-start' | 'flex-end';
}) {
  const colors = useColors();
  return (
    <Tap
      testID={testID}
      nativeID={nativeID}
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      {...MARK_TERTIARY}
      style={{ minHeight: size.touchTarget, justifyContent: 'center', alignItems: align }}
    >
      <Text variant="label" color={color ?? colors.brand}>
        {label}
      </Text>
    </Tap>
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

/** A panel of the Calm professional direction: the surface, a hairline border, radius 8 and a light shadow. */
export function Card({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  /** Sizing inside a layout (a column's flex basis); never colours. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <View
      testID={testID}
      style={[
        {
          backgroundColor: colors.surface,
          borderRadius: radius.card,
          borderWidth: stroke.hairline,
          borderColor: colors.border,
          padding: space.lg,
          gap: space.sm,
          ...tileShadow,
        },
        style,
      ]}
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
  buttonRef,
  disabled,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
  /** When several buttons on a page say the same: the visible label and what it is about. */
  accessibilityLabel?: string;
  /** Lets a screen move focus to the button after an action (web). */
  buttonRef?: React.Ref<TapRef>;
}) {
  const colors = useColors();
  return (
    <Tap
      ref={buttonRef}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      {...MARK_SECONDARY}
      style={({ pressed }) => ({
        minHeight: size.primaryButton,
        borderRadius: radius.button,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: space.xl,
        borderWidth: 1.5,
        borderColor: colors.brand,
        backgroundColor: pressed ? colors.brandTint : colors.surface,
      })}
    >
      <Text variant="answer" color={colors.brand} style={BUTTON_LABEL}>
        {label}
      </Text>
    </Tap>
  );
}
