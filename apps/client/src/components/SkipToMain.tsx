import { type ComponentRef, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { useColors, useI18n } from '../providers';
import { radius, space } from '../theme/tokens';
import { Tap, Text } from './ui';

/** The `id` of the main landmark; the skip link moves focus to it. */
export const MAIN_ID = 'main-content';

/** Moves focus to the main landmark (web); the page then reads on from its start. */
export function focusMain(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  document.getElementById(MAIN_ID)?.focus();
}

/**
 * First stop of a web page of the firm or the portal (AF47): hidden until it has focus, then jumps over the sidebar and
 * the bar to the main content. Not rendered on a phone app, which has no keyboard order to skip.
 */
export function SkipToMain() {
  const colors = useColors();
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  if (Platform.OS !== 'web') return null;
  return (
    <Tap
      testID="skip-to-main"
      accessibilityRole="link"
      accessibilityLabel={t('a11y.skipMain')}
      onFocus={() => setShown(true)}
      onBlur={() => setShown(false)}
      onPress={focusMain}
      style={{
        position: 'absolute',
        top: space.sm,
        left: space.sm,
        zIndex: 20,
        paddingHorizontal: space.lg,
        justifyContent: 'center',
        borderRadius: radius.pill,
        backgroundColor: colors.brand,
        // out of sight until focused, but still the first stop of the tab order (not display:none)
        opacity: shown ? 1 : 0,
        pointerEvents: shown ? 'auto' : 'none',
      }}
    >
      <Text variant="label" color={colors.onBrand}>
        {t('a11y.skipMain')}
      </Text>
    </Tap>
  );
}

/**
 * The main landmark of a frame that comes and goes with the width of the window (web). The role is put on the element
 * itself: given as a prop it changes the tag (`div` to `main`), and the browser would build everything inside anew, so
 * turning a tablet would lose what was typed. With `on` false the element stays and is no landmark.
 */
export function OptionalMain({ on, children }: Readonly<{ on: boolean; children: ReactNode }>) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    const element = ref.current as unknown as HTMLElement | null;
    if (on) element?.setAttribute('role', 'main');
    else element?.removeAttribute('role');
  }, [on]);
  return (
    <View ref={ref} {...(on ? { nativeID: MAIN_ID, tabIndex: -1 } : {})} style={{ flex: 1 }}>
      {children}
    </View>
  );
}

/** The main landmark the skip link lands on: focusable by script only (`tabIndex` -1), so it is no extra tab stop. */
export function MainLandmark({ children }: { children: ReactNode }) {
  return (
    <View nativeID={MAIN_ID} role="main" tabIndex={-1} style={{ flex: 1 }}>
      {children}
    </View>
  );
}
