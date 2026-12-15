import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Card, Field, LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { AckCheckbox } from '../../finish/components/AckCheckbox';
import { type Kind, type AskBody, NOTE_MAX, askBody, askProblem } from '../model/documentRequests';

export interface AskForDocumentsProps {
  kinds: Kind[];
  busy: boolean;
  /** Text of a refusal from the server, already translated. */
  error: string | undefined;
  onSend: (body: AskBody) => Promise<boolean>;
}

/** The accountant's checklist (N12, acting for the client): tick the kinds, add one optional note, send. */
export function AskForDocuments({ kinds, busy, error, onSend }: AskForDocumentsProps) {
  const { t } = useI18n();
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const [ticked, setTicked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | undefined>(undefined);

  const toggle = useCallback(
    (docType: string) =>
      setTicked((now) =>
        now.includes(docType) ? now.filter((d) => d !== docType) : [...now, docType],
      ),
    [],
  );
  const send = useCallback(async () => {
    const key = askProblem(ticked, note);
    if (key) return setProblem(t(key));
    setProblem(undefined);
    if (await onSend(askBody(ticked, note))) {
      setTicked([]);
      setNote('');
      setOpen(false);
    }
  }, [note, onSend, t, ticked]);

  if (!open) {
    return (
      <SecondaryButton
        testID="requests-ask-open"
        label={t('requests.ask.open')}
        onPress={() => setOpen(true)}
      />
    );
  }
  const shown = problem ?? error;
  return (
    <Card>
      <View style={{ gap: space.md }} testID="requests-ask">
        <Text variant="title" accessibilityRole="header">
          {t('requests.ask.title')}
        </Text>
        <Text color={colors.textSecondary}>{t('requests.ask.intro')}</Text>
        {kinds.map((k) => (
          <AckCheckbox
            key={k.docType}
            testID={`requests-kind-${k.docType}`}
            label={k.title}
            checked={ticked.includes(k.docType)}
            onToggle={() => toggle(k.docType)}
          />
        ))}
        <Field
          testID="requests-note"
          label={t('requests.ask.note')}
          hint={t('requests.ask.noteHint')}
          value={note}
          onChangeText={setNote}
          maxLength={NOTE_MAX + 50}
        />
        {shown ? (
          <Text color={colors.error} accessibilityRole="alert" testID="requests-ask-error">
            {shown}
          </Text>
        ) : null}
        <SecondaryButton
          testID="requests-ask-submit"
          label={t('requests.ask.submit')}
          onPress={busy ? () => undefined : () => void send()}
        />
        <LinkButton
          testID="requests-ask-close"
          label={t('requests.ask.cancel')}
          onPress={() => setOpen(false)}
          align="flex-start"
        />
      </View>
    </Card>
  );
}
