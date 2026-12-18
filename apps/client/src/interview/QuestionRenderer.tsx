import { type ReactNode, useCallback, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { PrimaryButton, Text } from '../components/ui';
import { useColors, useI18n } from '../providers';
import { size, space } from '../theme/tokens';
import { MultiChoice, SingleChoice } from './choices';
import { consume, isEditableTarget, isOtherControl, isPlainEnter, useKeydown } from './keyboard';
import { useShortcuts } from './shortcuts';
import {
  AmountField,
  CountryField,
  DateField,
  IdentifierField,
  NumberField,
  PercentField,
  TextField,
} from './fields';
import {
  fromStoredValue,
  isReadyToSave,
  rendererFor,
  serializeInput,
  toAnswerValue,
  toggleMulti,
} from './logic';
import type { DateParts, RawInput } from './logic';
import type { AnswerValue, Question } from './types';

/**
 * Renders the answer part of one question from data only; the heading (guide, question text,
 * "why do we ask") is passed in as `header` and shown above the answers. Mount it with `key={question.key}` so its input resets
 * when the question changes. Unknown question types are shown as a text field (contract rule 2).
 */
export function QuestionRenderer({
  question,
  currency,
  stored,
  serverError,
  busy,
  header,
  inline = false,
  buttonAt = 'phone',
  onSubmit,
}: {
  question: Question;
  currency: string;
  stored: AnswerValue | null;
  /** Error code from the server for the last submit, if any. */
  serverError?: string | undefined;
  busy: boolean;
  header: ReactNode;
  /**
   * Desktop block page: no scroll area and no Continue button of its own. Text-like fields save
   * when they lose focus, a country when it is picked, a multi-choice with its own confirm button.
   */
  inline?: boolean;
  /**
   * Where the primary button sits. `phone` (default): pinned to the bottom, full width.
   * `start` (desktop) and `centre` (tablet): right under the content, 320 wide.
   */
  buttonAt?: 'phone' | 'start' | 'centre';
  onSubmit: (value: AnswerValue) => void;
}) {
  const { lang, t, errorText } = useI18n();
  const colors = useColors();
  const kind = rendererFor(question.type);
  const [raw, setRaw] = useState<RawInput>(() => fromStoredValue(question, stored, lang));
  const [localError, setLocalError] = useState<string | undefined>(undefined);
  // what was last sent (or stored), so leaving a field untouched does not send it again
  const sent = useRef(serializeInput(raw));

  const errorCode = localError ?? serverError;

  const submit = useCallback(
    (input: RawInput) => {
      const result = toAnswerValue(question, input);
      if ('error' in result) {
        setLocalError(result.error);
        return;
      }
      setLocalError(undefined);
      sent.current = serializeInput(input);
      onSubmit(result.ok);
    },
    [question, onSubmit],
  );

  const saveOnBlur = inline
    ? () => {
        if (isReadyToSave(raw) && serializeInput(raw) !== sent.current) submit(raw);
      }
    : undefined;

  const change = useCallback((next: RawInput) => {
    setRaw(next);
    setLocalError(undefined);
  }, []);

  const common = {
    question,
    hasError: Boolean(errorCode),
    onSubmit: () => submit(raw),
    ...(saveOnBlur ? { onBlur: saveOnBlur } : {}),
  };
  const text = typeof raw === 'string' ? raw : '';

  let field: React.ReactNode;
  switch (kind) {
    case 'single':
      field = (
        <SingleChoice
          question={question}
          value={text}
          disabled={busy}
          keyboard={!inline}
          onSubmit={(v) => {
            setRaw(v);
            submit(v);
          }}
        />
      );
      break;
    case 'multi':
      field = (
        <MultiChoice
          question={question}
          value={Array.isArray(raw) ? raw : []}
          onToggle={(option) => {
            // functional update: two quick taps must both count, never read a stale selection
            setRaw((prev) => toggleMulti(question, Array.isArray(prev) ? prev : [], option));
            setLocalError(undefined);
          }}
        />
      );
      break;
    case 'money':
      field = (
        <AmountField {...common} currency={currency} value={text} onChange={(v) => change(v)} />
      );
      break;
    case 'number':
      field = <NumberField {...common} value={text} onChange={(v) => change(v)} />;
      break;
    case 'percent':
      field = <PercentField {...common} value={text} onChange={(v) => change(v)} />;
      break;
    case 'date':
      field = (
        <DateField
          {...common}
          value={typeof raw === 'object' && !Array.isArray(raw) ? raw : emptyDate}
          onChange={(v: DateParts) => change(v)}
        />
      );
      break;
    case 'identifier':
      field = <IdentifierField {...common} value={text} onChange={(v) => change(v)} />;
      break;
    case 'country':
      field = (
        <CountryField
          {...common}
          value={text}
          onChange={(v) => {
            change(v);
            // on the block page picking a country is the confirmation
            if (inline) submit(v);
          }}
        />
      );
      break;
    default:
      field = <TextField {...common} value={text} onChange={(v) => change(v)} />;
  }

  const needsContinue = kind !== 'single';
  const multiEmpty = kind === 'multi' && (!Array.isArray(raw) || raw.length === 0);

  // Enter continues from anywhere on the page that is not a field or another button. A single
  // choice handles its own keys (SingleChoice); on the block page every question would answer.
  useKeydown((e) => {
    if (!isPlainEnter(e) || isEditableTarget(e.target) || isOtherControl(e.target)) return;
    if (busy || multiEmpty) return;
    consume(e);
    submit(raw);
  }, !inline && needsContinue);
  // Alt+Right continues from anywhere, also from inside a field (it types nothing)
  useShortcuts({ next: () => !busy && !multiEmpty && submit(raw) }, !inline && needsContinue);
  const errorLine = errorCode ? (
    <Text variant="label" color={colors.error} accessibilityRole="alert" testID="field-error">
      {`⚠ ${errorText(errorCode)}`}
    </Text>
  ) : null;

  if (inline) {
    return (
      <View style={{ gap: space.lg }}>
        {header}
        {field}
        {errorLine}
        {kind === 'multi' ? (
          <PrimaryButton
            testID="confirm"
            label={t('interview.confirm')}
            loading={busy}
            disabled={multiEmpty}
            onPress={() => submit(raw)}
          />
        ) : null}
      </View>
    );
  }

  const framed = buttonAt !== 'phone';
  return (
    <View style={framed ? { flexShrink: 1 } : { flex: 1 }}>
      <ScrollView
        style={framed ? { flexGrow: 0, flexShrink: 1 } : { flex: 1 }}
        contentContainerStyle={{ gap: space.lg, paddingBottom: space.lg }}
        keyboardShouldPersistTaps="handled"
      >
        {header}
        {field}
        {errorLine}
      </ScrollView>
      <View style={{ gap: space.sm, paddingTop: space.md, ...buttonBox(buttonAt) }}>
        {needsContinue ? (
          <PrimaryButton
            testID="continue"
            label={t('common.continue')}
            loading={busy}
            disabled={multiEmpty}
            onPress={() => submit(raw)}
          />
        ) : null}
      </View>
    </View>
  );
}

/** Box of the primary button: full width on a phone, 320 wide under the content elsewhere. */
function buttonBox(at: 'phone' | 'start' | 'centre') {
  if (at === 'phone') return {};
  return {
    width: size.frameButton,
    maxWidth: '100%',
    alignSelf: at === 'start' ? 'flex-start' : 'center',
  } as const;
}

const emptyDate: DateParts = { day: '', month: '', year: '' };
