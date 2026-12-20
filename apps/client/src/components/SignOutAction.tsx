import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, View } from 'react-native';
import { consume, useKeydown } from '../interview/keyboard';
import { useColors, useI18n } from '../providers';
import { fixed, radius, size, space, stroke } from '../theme/tokens';
import { Area } from './buttons';
import { useFocusReturn } from './ShortcutsHost';
import { PrimaryButton, SecondaryButton, Tap, type TapRef, Text } from './ui';

/**
 * "Sign out" (DM07): a left-aligned outlined button under a divider; it only asks. The dialog ("Sign out?") holds
 * Cancel and the confirm; Cancel, Escape and a tap outside close it without signing out. The modal moves focus into
 * the dialog and back to the button on the web. `label` lets a screen keep its own wording for the button.
 */
export function SignOutAction({
  onSignOut,
  label,
  testID = 'sign-out-action',
}: Readonly<{
  onSignOut: () => void;
  label?: string;
  testID?: string;
}>) {
  const { t } = useI18n();
  const colors = useColors();
  const [asking, setAsking] = useState(false);
  const close = useCallback(() => {
    setAsking(false);
  }, []);
  const cancelRef = useRef<TapRef>(null);
  useFocusReturn(asking);
  // the safe choice gets focus when the dialog opens; Escape closes it (web)
  useEffect(() => {
    if (asking) (cancelRef.current as unknown as HTMLElement | null)?.focus();
  }, [asking]);
  useKeydown((e) => {
    if (e.key === 'Escape') {
      consume(e);
      close();
    }
  }, asking);
  return (
    <View style={{ gap: space.lg }}>
      <View style={{ height: stroke.hairline, backgroundColor: colors.border }} />
      <View style={{ alignSelf: 'flex-start' }}>
        <SecondaryButton
          testID={testID}
          label={label ?? t('signout.button')}
          onPress={() => {
            setAsking(true);
          }}
        />
      </View>
      {asking ? (
        <Modal
          visible
          transparent
          animationType="none"
          onRequestClose={close}
          accessibilityViewIsModal
        >
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <Tap
              testID={`${testID}-backdrop`}
              accessibilityRole="button"
              accessibilityLabel={t('confirm.cancel')}
              onPress={close}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                backgroundColor: fixed.helpScrim,
              }}
            />
            <View
              testID={`${testID}-dialog`}
              accessibilityRole="none"
              role="alertdialog"
              aria-modal
              aria-labelledby={`${testID}-title`}
              aria-describedby={`${testID}-body`}
              style={{
                width: '88%',
                maxWidth: size.phoneColumn,
                gap: space.md,
                padding: size.screenPadding,
                borderRadius: radius.card,
                backgroundColor: colors.surface,
              }}
            >
              <Text
                variant="title"
                nativeID={`${testID}-title`}
                accessibilityRole="header"
                aria-level={2}
              >
                {t('signout.title')}
              </Text>
              <Text nativeID={`${testID}-body`} color={colors.textSecondary}>
                {t('signout.body')}
              </Text>
              <Area name={`${testID}-dialog`}>
                <View style={{ gap: space.sm }}>
                  <SecondaryButton
                    testID={`${testID}-cancel`}
                    buttonRef={cancelRef}
                    label={t('confirm.cancel')}
                    onPress={close}
                  />
                  <PrimaryButton
                    testID={`${testID}-confirm`}
                    label={t('signout.confirm')}
                    onPress={() => {
                      close();
                      onSignOut();
                    }}
                  />
                </View>
              </Area>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}
