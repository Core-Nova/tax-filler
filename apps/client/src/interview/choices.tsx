import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { AnswerTile } from '../components/AnswerTile';
import { useI18n } from '../providers';
import { motion, space } from '../theme/tokens';
import { localText } from './logic';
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

/** Answer buttons: tapping one selects it, shows the selection briefly, then submits. */
export function SingleChoice({
  question,
  value,
  disabled,
  onSubmit,
}: {
  question: Question;
  value: string;
  disabled?: boolean;
  onSubmit: (value: string) => void;
}) {
  const { lang, t } = useI18n();
  const delay = useAdvanceDelay();
  const [picked, setPicked] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => setPicked(value), [value, question.key]);

  const options = question.options ?? [];
  return (
    <View style={{ gap: space.md }} accessibilityRole="radiogroup">
      {options.map((o, i) => {
        const label = localText(o.label, lang);
        return (
          <AnswerTile
            key={o.value}
            testID={`option-${o.value}`}
            label={label}
            accessibilityLabel={`${label}, ${i + 1} ${t('interview.optionCount')} ${options.length}`}
            selected={picked === o.value}
            disabled={disabled}
            onPress={() => {
              if (disabled) return;
              setPicked(o.value);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => onSubmit(o.value), delay);
            }}
          />
        );
      })}
    </View>
  );
}

/** Answer buttons with visible check marks; the screen's Continue button submits. */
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
  return (
    <View style={{ gap: space.md }}>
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
