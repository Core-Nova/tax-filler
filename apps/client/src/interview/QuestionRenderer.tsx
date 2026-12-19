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
  const { lang, t } = useI18n();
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
    ? () => isReadyToSave(raw) && serializeInput(raw) !== sent.current && submit(raw)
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

  const field = renderField({
    kind,
    question,
    raw,
    busy,
    inline,
    currency,
    common,
    change,
    submit,
    setRaw,
    setLocalError,
  });

  const needsContinue = kind !== 'single';
  const multiEmpty = kind === 'multi' && (!Array.isArray(raw) || raw.length === 0);

  useContinueKeys({ enabled: !inline && needsContinue, busy, multiEmpty, raw, submit });

  // the block page confirms a multi-choice; the page layout continues from every kind but a single choice
  const showButton = inline ? kind === 'multi' : needsContinue;
  const actionButton = showButton ? (
    <PrimaryButton
      testID={inline ? 'confirm' : 'continue'}
      label={t(inline ? 'interview.confirm' : 'common.continue')}
      loading={busy}
      disabled={multiEmpty}
      onPress={() => submit(raw)}
    />
  ) : null;

  if (inline) {
    return (
      <View style={{ gap: space.lg }}>
        {header}
        {field}
        <FieldError code={errorCode} />
        {actionButton}
      </View>
    );
  }

  return (
    <FramedLayout
      buttonAt={buttonAt}
      header={header}
      field={field}
      errorLine={<FieldError code={errorCode} />}
      continueButton={actionButton}
    />
  );
}

/** The red "⚠ ..." line under a field; nothing without an error code. */
function FieldError({ code }: { code: string | undefined }) {
  const { errorText } = useI18n();
  const colors = useColors();
  if (!code) return null;
  return (
    <Text variant="label" color={colors.error} accessibilityRole="alert" testID="field-error">
      {`⚠ ${errorText(code)}`}
    </Text>
  );
}

interface ContinueKeys {
  enabled: boolean;
  busy: boolean;
  multiEmpty: boolean;
  raw: RawInput;
  submit: (input: RawInput) => void;
}

function useContinueKeys({ enabled, busy, multiEmpty, raw, submit }: ContinueKeys) {
  // Enter continues from anywhere on the page that is not a field or another button. A single
  // choice handles its own keys (SingleChoice); on the block page every question would answer.
  useKeydown((e) => {
    if (!isPlainEnter(e) || isEditableTarget(e.target) || isOtherControl(e.target)) return;
    if (busy || multiEmpty) return;
    consume(e);
    submit(raw);
  }, enabled);
  // Alt+Right continues from anywhere, also from inside a field (it types nothing)
  useShortcuts({ next: () => !busy && !multiEmpty && submit(raw) }, enabled);
}

/** The scrolling page layout: content on top, the Continue button below it. */
function FramedLayout({
  buttonAt,
  header,
  field,
  errorLine,
  continueButton,
}: {
  buttonAt: 'phone' | 'start' | 'centre';
  header: ReactNode;
  field: ReactNode;
  errorLine: ReactNode;
  continueButton: ReactNode;
}) {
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
        {continueButton}
      </View>
    </View>
  );
}

interface FieldContext {
  kind: ReturnType<typeof rendererFor>;
  question: Question;
  raw: RawInput;
  busy: boolean;
  inline: boolean;
  currency: string;
  common: {
    question: Question;
    hasError: boolean;
    onSubmit: () => void;
    onBlur?: () => void;
  };
  change: (next: RawInput) => void;
  submit: (input: RawInput) => void;
  setRaw: (next: RawInput | ((prev: RawInput) => RawInput)) => void;
  setLocalError: (error: string | undefined) => void;
}

/** The input control for one question kind (a plain function: it holds no state of its own). */
function renderField(ctx: FieldContext): ReactNode {
  const { question, raw, busy, inline, currency, common, change, submit } = ctx;
  const text = typeof raw === 'string' ? raw : '';
  const { setRaw, setLocalError } = ctx;
  let field: ReactNode;
  switch (ctx.kind) {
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
  return field;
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
