import { useEffect, useRef } from 'react';
import { Animated, Platform, View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { SAVED_VISIBLE_MS, type SaveState } from '../model/saveStatus';

const FADE_MS = 800;

/**
 * Small status next to the progress: "Saving…", "Saved" (fades out) or, when the answer waits in
 * the offline queue, "Not saved, trying again" with a Retry link. The wrapper is always in the
 * page and is a polite live region, so a change is announced without moving focus. State is
 * words and a mark, never colour alone.
 */
export function SaveIndicator({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  const colors = useColors();
  const { t } = useI18n();
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    opacity.setValue(1);
    if (state !== 'saved') return undefined;
    const fade = Animated.timing(opacity, {
      toValue: 0,
      duration: FADE_MS,
      delay: SAVED_VISIBLE_MS - FADE_MS,
      useNativeDriver: Platform.OS !== 'web',
    });
    fade.start();
    return () => fade.stop();
  }, [state, opacity]);

  const text =
    state === 'saving'
      ? `… ${t('save.saving')}`
      : state === 'saved'
        ? `✓ ${t('save.saved')}`
        : state === 'queued'
          ? `⚠ ${t('save.queued')}`
          : '';
  const color = state === 'queued' ? colors.warning : colors.textSecondary;
  return (
    <View
      testID="save-indicator"
      accessibilityLiveRegion="polite"
      aria-live="polite"
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 20 }}
    >
      {text ? (
        <Animated.View style={{ opacity }}>
          <Text variant="caption" color={color} testID="save-text">
            {text}
          </Text>
        </Animated.View>
      ) : null}
      {state === 'queued' ? (
        <LinkButton testID="save-retry" label={t('save.retry')} onPress={onRetry} />
      ) : null}
    </View>
  );
}
