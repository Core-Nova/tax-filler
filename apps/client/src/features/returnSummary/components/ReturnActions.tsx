import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../../../api/client';
import {
  Card,
  Field,
  LinkButton,
  PrimaryButton,
  SecondaryButton,
  Text,
} from '../../../components/ui';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { ReturnApi } from '../api/returnApi';
import {
  INVOICES_PATH,
  MESSAGES_PATH,
  paidOnProblem,
  problemKey,
  type ReturnView,
} from '../model/returnSummary';

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'generic');

/** Runs one call of the return API with a busy flag and the code of its failure. */
function useCall(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const run = useCallback(
    async (call: () => Promise<void>) => {
      setBusy(true);
      setError(undefined);
      try {
        await call();
        onDone();
      } catch (e) {
        setError(codeOf(e));
      } finally {
        setBusy(false);
      }
    },
    [onDone],
  );
  return { busy, error, run };
}

function ErrorLine({ code }: Readonly<{ code: string | undefined }>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!code) return null;
  return (
    <Text testID="rs-error" color={colors.error} accessibilityRole="alert">
      {copyOf(problemKey(code))}
    </Text>
  );
}

/** Approve in person: one button, then a confirm step that says what approving does. */
export function ApproveBlock({
  api,
  view,
  onDone,
}: Readonly<{ api: ReturnApi; view: ReturnView; onDone: () => void }>) {
  const copyOf = useCopy();
  const [confirming, setConfirming] = useState(false);
  const { busy, error, run } = useCall(onDone);
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="rs-approve">
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {copyOf('portal.rs.approve.title')}
        </Text>
        <Text>{copyOf('portal.rs.approve.text')}</Text>
        {confirming ? (
          <View style={{ gap: space.sm }} testID="rs-approve-confirm">
            <Text accessibilityRole="alert">{copyOf('portal.rs.approve.confirm')}</Text>
            <PrimaryButton
              testID="rs-approve-yes"
              label={copyOf('portal.rs.approve.yes')}
              loading={busy}
              onPress={() => {
                void run(() => api.approve(view.version));
              }}
            />
            <SecondaryButton
              testID="rs-approve-no"
              label={copyOf('portal.rs.approve.no')}
              onPress={() => {
                setConfirming(false);
              }}
            />
          </View>
        ) : (
          <PrimaryButton
            testID="rs-approve-open"
            label={copyOf('portal.rs.approve.open')}
            onPress={() => {
              setConfirming(true);
            }}
          />
        )}
        <ErrorLine code={error} />
      </View>
    </Card>
  );
}

/** Ask a question: the text goes to the firm's chat; afterwards a link to the messages. */
export function QuestionBlock({ api }: Readonly<{ api: ReturnApi }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const onDone = useCallback(() => {
    setSent(true);
    setText('');
  }, []);
  const { busy, error, run } = useCall(onDone);
  const empty = text.trim() === '';
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="rs-question">
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {copyOf('portal.rs.question.title')}
        </Text>
        <Field
          testID="rs-question-text"
          label={copyOf('portal.rs.question.label')}
          value={text}
          multiline
          maxLength={5000}
          onChangeText={setText}
        />
        {sent ? (
          <Text testID="rs-question-sent" aria-live="polite" color={colors.textSecondary}>
            {copyOf('portal.rs.question.sent')}
          </Text>
        ) : null}
        <ErrorLine code={error} />
        <SecondaryButton
          testID="rs-question-send"
          label={copyOf('portal.rs.question.send')}
          disabled={empty || busy}
          onPress={() => {
            void run(() => api.question(text.trim()));
          }}
        />
        <LinkButton
          testID="rs-question-chat"
          align="flex-start"
          label={copyOf('portal.rs.question.chat')}
          onPress={() => {
            router.push(toHref(MESSAGES_PATH));
          }}
        />
      </View>
    </Card>
  );
}

/** Her own note of the day she paid: not a payment; the link goes to the firm's invoices. */
export function PaidNote({
  api,
  view,
  today,
  onDone,
}: Readonly<{ api: ReturnApi; view: ReturnView; today: string; onDone: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const router = useRouter();
  const [day, setDay] = useState(view.paidOn ?? today);
  const [problem, setProblem] = useState<string | null>(null);
  const { busy, error, run } = useCall(onDone);
  const save = useCallback(() => {
    const found = paidOnProblem(day, today, view.taxYear);
    setProblem(found);
    if (!found) void run(() => api.paid(day.trim()));
  }, [api, day, run, today, view.taxYear]);
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="rs-paid">
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {copyOf('portal.rs.paid.title')}
        </Text>
        <Text color={colors.textSecondary}>{copyOf('portal.rs.paid.text')}</Text>
        {view.paidOn ? (
          <Text testID="rs-paid-on">
            {copyOf('portal.rs.paid.on', { date: formatDate(view.paidOn, lang) })}
          </Text>
        ) : null}
        <Field
          testID="rs-paid-day"
          label={copyOf('portal.rs.paid.label')}
          hint={copyOf('portal.rs.paid.hint')}
          value={day}
          onChangeText={setDay}
          {...(problem ? { error: copyOf(problem) } : {})}
        />
        <ErrorLine code={error} />
        <SecondaryButton
          testID="rs-paid-save"
          label={copyOf('portal.rs.paid.save')}
          disabled={busy}
          onPress={save}
        />
        <LinkButton
          testID="rs-invoices"
          align="flex-start"
          label={copyOf('portal.rs.invoices')}
          onPress={() => {
            router.push(toHref(INVOICES_PATH));
          }}
        />
      </View>
    </Card>
  );
}
