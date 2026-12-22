import { useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { useCopy } from '../../../i18n/useCopy';
import { space } from '../../../theme/tokens';
import { ChipButton } from '../../firm/components/FirmParts';
import { laterProblem, todayText } from '../model/returnDocuments';

export type Panel = 'dont' | 'later' | 'ask';

interface FormProps {
  lineId: string;
  busy: boolean;
  onCancel: () => void;
}

/** One small form under a line: its fields, "Send" and "Cancel"; the first problem shows as an alert. */
function FormFrame({
  lineId,
  panel,
  busy,
  problem,
  onSend,
  onCancel,
  children,
}: Readonly<{
  lineId: string;
  panel: Panel;
  busy: boolean;
  problem: string | undefined;
  onSend: () => void;
  onCancel: () => void;
  children: React.ReactNode;
}>) {
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <View style={{ gap: space.sm }} testID={`rd-form-${panel}-${lineId}`}>
      {children}
      {problem ? (
        <Text testID={`rd-form-problem-${lineId}`} color={colors.error} accessibilityRole="alert">
          {copyOf(problem)}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <PrimaryButton
          testID={`rd-send-${panel}-${lineId}`}
          label={copyOf('portal.rd.send')}
          loading={busy}
          onPress={onSend}
        />
        <ChipButton
          testID={`rd-cancel-${panel}-${lineId}`}
          label={copyOf('portal.rd.cancel')}
          onPress={onCancel}
        />
      </View>
    </View>
  );
}

/** "I don't have this": an optional note for the firm. */
export function DontHaveForm({
  lineId,
  busy,
  onCancel,
  onSend,
}: Readonly<FormProps & { onSend: (note: string) => void }>) {
  const copyOf = useCopy();
  const [note, setNote] = useState('');
  return (
    <FormFrame
      lineId={lineId}
      panel="dont"
      busy={busy}
      problem={undefined}
      onCancel={onCancel}
      onSend={() => {
        onSend(note.trim());
      }}
    >
      <Field
        testID={`rd-note-${lineId}`}
        label={copyOf('portal.rd.noteLabel')}
        value={note}
        maxLength={500}
        multiline
        onChangeText={setNote}
      />
    </FormFrame>
  );
}

/** "Not available yet": the day it will exist, checked before it is sent. */
export function LaterForm({
  lineId,
  busy,
  onCancel,
  onSend,
}: Readonly<FormProps & { onSend: (until: string) => void }>) {
  const copyOf = useCopy();
  const [until, setUntil] = useState('');
  const [problem, setProblem] = useState<string | undefined>(undefined);
  return (
    <FormFrame
      lineId={lineId}
      panel="later"
      busy={busy}
      problem={problem}
      onCancel={onCancel}
      onSend={() => {
        const found = laterProblem(until, todayText());
        setProblem(found ? `portal.rd.err.${found}` : undefined);
        if (!found) onSend(until.trim());
      }}
    >
      <Field
        testID={`rd-until-${lineId}`}
        label={copyOf('portal.rd.untilLabel')}
        hint={copyOf('portal.rd.untilHint')}
        value={until}
        maxLength={10}
        keyboardType="numbers-and-punctuation"
        onChangeText={setUntil}
      />
    </FormFrame>
  );
}

/** "Ask about this": the question that goes to the firm's chat about this line. */
export function AskForm({
  lineId,
  busy,
  onCancel,
  onSend,
}: Readonly<FormProps & { onSend: (body: string) => void }>) {
  const copyOf = useCopy();
  const [body, setBody] = useState('');
  const [problem, setProblem] = useState<string | undefined>(undefined);
  return (
    <FormFrame
      lineId={lineId}
      panel="ask"
      busy={busy}
      problem={problem}
      onCancel={onCancel}
      onSend={() => {
        const text = body.trim();
        setProblem(text ? undefined : 'portal.rd.err.empty_question');
        if (text) onSend(text);
      }}
    >
      <Field
        testID={`rd-question-${lineId}`}
        label={copyOf('portal.rd.askLabel')}
        value={body}
        maxLength={5000}
        multiline
        onChangeText={setBody}
      />
    </FormFrame>
  );
}
