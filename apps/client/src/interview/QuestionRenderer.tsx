import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, LinkButton, PrimaryButton, Text } from '../components/ui';
import { useColors, useI18n } from '../providers';
import { space } from '../theme/tokens';
import { MultiChoice, SingleChoice } from './choices';
import {
  AmountField,
  CountryField,
  DateField,
  NumberField,
  PercentField,
  TextField,
} from './fields';
import { fromStoredValue, localText, rendererFor, toAnswerValue, toggleMulti } from './logic';
import type { DateParts, RawInput } from './logic';
import type { AnswerValue, Question } from './types';

/**
 * Renders one question from data only. Mount it with `key={question.key}` so its input resets
 * when the question changes. Unknown question types are shown as a text field (contract rule 2).
 */
export function QuestionRenderer({
  question,
  currency,
  stored,
  serverError,
  busy,
  canGoBack,
  onGoBack,
  onSubmit,
}: {
  question: Question;
  currency: string;
  stored: AnswerValue | null;
  /** Error code from the server for the last submit, if any. */
  serverError?: string | undefined;
  busy: boolean;
  canGoBack: boolean;
  onGoBack: () => void;
  onSubmit: (value: AnswerValue) => void;
}) {
  const { lang, t, errorText } = useI18n();
  const colors = useColors();
  const kind = rendererFor(question.type);
  const [raw, setRaw] = useState<RawInput>(() => fromStoredValue(question, stored, lang));
  const [localError, setLocalError] = useState<string | undefined>(undefined);
  const [helpOpen, setHelpOpen] = useState(false);

  const errorCode = localError ?? serverError;

  function submit(input: RawInput) {
    const result = toAnswerValue(question, input);
    if ('error' in result) {
      setLocalError(result.error);
      return;
    }
    setLocalError(undefined);
    onSubmit(result.ok);
  }

  function change(next: RawInput) {
    setRaw(next);
    setLocalError(undefined);
  }

  const common = { question, hasError: Boolean(errorCode), onSubmit: () => submit(raw) };
  const text = typeof raw === 'string' ? raw : '';

  let field: React.ReactNode;
  switch (kind) {
    case 'single':
      field = (
        <SingleChoice
          question={question}
          value={text}
          disabled={busy}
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
    case 'country':
      field = <CountryField {...common} value={text} onChange={(v) => change(v)} />;
      break;
    default:
      field = <TextField {...common} value={text} onChange={(v) => change(v)} />;
  }

  const needsContinue = kind !== 'single';
  const multiEmpty = kind === 'multi' && (!Array.isArray(raw) || raw.length === 0);
  const help = localText(question.help, lang);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.lg, paddingBottom: space.lg }}
        keyboardShouldPersistTaps="handled"
      >
        <Text variant="question" accessibilityRole="header" testID="question-text">
          {localText(question.text, lang)}
        </Text>
        {help ? (
          <View style={{ gap: space.sm }}>
            <LinkButton
              testID="help-link"
              label={helpOpen ? t('interview.helpHide') : t('interview.help')}
              onPress={() => setHelpOpen((o) => !o)}
            />
            {helpOpen ? (
              <Card>
                <Text testID="help-text">{help}</Text>
              </Card>
            ) : null}
          </View>
        ) : null}
        {field}
        {errorCode ? (
          <Text variant="label" color={colors.error} accessibilityRole="alert" testID="field-error">
            {`⚠ ${errorText(errorCode)}`}
          </Text>
        ) : null}
      </ScrollView>
      <View style={{ gap: space.sm, paddingTop: space.md }}>
        {needsContinue ? (
          <PrimaryButton
            testID="continue"
            label={t('common.continue')}
            loading={busy}
            disabled={multiEmpty}
            onPress={() => submit(raw)}
          />
        ) : null}
        {canGoBack ? (
          <LinkButton testID="back" label={t('common.back')} onPress={onGoBack} />
        ) : null}
      </View>
    </View>
  );
}

const emptyDate: DateParts = { day: '', month: '', year: '' };
