import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';
import { AnswerTile } from '../components/AnswerTile';
import { useColors, useI18n } from '../providers';
import { motion, space } from '../theme/tokens';
import {
  consume,
  digitOf,
  isEditableTarget,
  isOtherControl,
  isPlainEnter,
  tileValueOf,
  useKeydown,
} from './keyboard';
import { UNSURE_VALUE, localText, orderedOptions } from './logic';
import { Text } from '../components/ui';
import type { Question } from './types';

/** Auto-advance waits longer when a screen reader is on, so the choice can be heard. */
const SCREEN_READER_DELAY_MS = 1000;

function useAdvanceDelay(): number {
  const [delay, setDelay] = useState<number>(motion.durationMs);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => {
        if (live && on) setDelay(SCREEN_READER_DELAY_MS);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return delay;
}

/**
 * Answer buttons: tapping one selects it, shows the selection briefly, then submits. A "Not sure"
 * option is shown last and quieter. With `keyboard` (web): number keys 1 to 9 pick the answer of
 * that position, Enter (also on a focused answer) continues at once.
 */
export function SingleChoice({
  question,
  value,
  disabled,
  keyboard = false,
  onSubmit,
}: {
  question: Question;
  value: string;
  disabled?: boolean;
  keyboard?: boolean;
  onSubmit: (value: string) => void;
}) {
  const { lang, t } = useI18n();
  const colors = useColors();
  const delay = useAdvanceDelay();
  const [picked, setPicked] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const sent = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    setPicked(value);
    sent.current = false;
  }, [value, question.key]);

  const options = orderedOptions(question);
  const send = useCallback(
    (v: string) => {
      if (sent.current) return;
      sent.current = true;
      clearTimeout(timer.current);
      onSubmit(v);
    },
    [onSubmit],
  );
  const pick = useCallback(
    (v: string) => {
      if (disabled) return;
      setPicked(v);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => send(v), delay);
    },
    [disabled, delay, send],
  );

  useKeydown((e) => {
    if (disabled || isEditableTarget(e.target)) return;
    const n = digitOf(e);
    const option = n === null ? undefined : options[n - 1];
    if (option) {
      consume(e);
      pick(option.value);
      return;
    }
    if (!isPlainEnter(e) || isOtherControl(e.target)) return;
    const chosen = tileValueOf(e.target) ?? picked;
    if (chosen) {
      consume(e);
      setPicked(chosen);
      send(chosen);
    }
  }, keyboard);

  const showKeys = keyboard && Platform.OS === 'web';
  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.md }} accessibilityRole="radiogroup">
        {options.map((o, i) => {
          const label = localText(o.label, lang);
          const unsure = o.value === UNSURE_VALUE;
          return (
            <View key={o.value} style={unsure ? { marginTop: space.sm } : undefined}>
              <AnswerTile
                testID={`option-${o.value}`}
                label={label}
                accessibilityLabel={`${label}, ${i + 1} ${t('interview.optionCount')} ${options.length}`}
                selected={picked === o.value}
                disabled={disabled}
                {...(unsure ? { secondary: true } : {})}
                {...(showKeys && i < 9 ? { hotkey: i + 1 } : {})}
                onPress={() => pick(o.value)}
              />
            </View>
          );
        })}
      </View>
      {showKeys ? (
        <Text variant="caption" color={colors.textSecondary} testID="keys-hint">
          {t('interview.keysHint')}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Answer buttons with visible check marks; the screen's Continue button submits. On the web Space
 * ticks the focused answer (the checkbox pattern); the browser only gives Enter to these tiles.
 */
export function MultiChoice({
  question,
  value,
  onToggle,
}: {
  question: Question;
  value: string[];
  /** Toggles one option; the parent applies it to the latest selection. */
  onToggle: (option: string) => void;
}) {
  const { lang, t } = useI18n();
  const options = question.options ?? [];
  const box = useRef<ComponentRef<typeof View>>(null);
  // only this question's tiles: the block page shows several multi-choice questions at once
  useKeydown((e) => {
    const inside = (box.current as unknown as Element | null)?.contains(e.target as Node);
    const plainSpace = e.key === ' ' && !e.ctrlKey && !e.altKey && !e.metaKey;
    const picked = inside && plainSpace ? tileValueOf(e.target) : null;
    if (picked === null || picked === undefined) return;
    consume(e);
    onToggle(picked);
  }, true);
  return (
    <View ref={box} style={{ gap: space.md }}>
      {options.map((o, i) => {
        const label = localText(o.label, lang);
        return (
          <AnswerTile
            key={o.value}
            multi
            testID={`option-${o.value}`}
            label={label}
            accessibilityLabel={`${label}, ${i + 1} ${t('interview.optionCount')} ${options.length}`}
            selected={value.includes(o.value)}
            onPress={() => onToggle(o.value)}
          />
        );
      })}
    </View>
  );
}
