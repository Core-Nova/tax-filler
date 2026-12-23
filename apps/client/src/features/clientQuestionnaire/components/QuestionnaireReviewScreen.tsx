import { Redirect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../../../api/client';
import { LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { useCopy } from '../../../i18n/useCopy';
import { formatDate } from '../../../i18n/dates';
import { space } from '../../../theme/tokens';
import { toHref } from '../../../platform';
import { useLoad } from '../../../api/query/useLoad';
import { useFlag } from '../../flags/useFlag';
import { FirmFrame, LoadGate } from '../../firm/components/FirmParts';
import type { QuestionnaireApi } from '../api/questionnaireApi';
import { useHttpQuestionnaireApi } from '../hooks/useQuestionnaireFlow';
import {
  LOCKED,
  NOT_STARTED,
  PORTAL_HOME,
  QUESTIONNAIRE_PATH,
  canSend,
  lockLineKey,
  lockReasonOf,
  type QuestionnaireReview,
} from '../model/questionnaire';
import { AnswerList, SectionProgress } from './QuestionnaireParts';

/** Under the answers: where she stands (sent, locked, not complete) and "Send to the firm". */
function SendPart({
  review,
  busy,
  error,
  onSend,
}: Readonly<{
  review: QuestionnaireReview;
  busy: boolean;
  error: string | undefined;
  onSend: () => void;
}>) {
  const colors = useColors();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const { progress } = review;
  if (progress.locked) {
    return (
      <Text testID="q-locked" accessibilityRole="alert">
        {copyOf(lockLineKey(lockReasonOf(progress.lockReason)))}
      </Text>
    );
  }
  const notComplete = !progress.complete || error === 'case_not_complete';
  return (
    <View style={{ gap: space.sm }}>
      {progress.submittedAt ? (
        <Text testID="q-sent" aria-live="polite">
          {copyOf('portal.q.review.sent', { date: formatDate(progress.submittedAt, lang) })}
        </Text>
      ) : null}
      {notComplete ? (
        <Text testID="q-not-complete" color={colors.error} accessibilityRole="alert">
          {copyOf('portal.q.review.notComplete')}
        </Text>
      ) : null}
      {error && error !== 'case_not_complete' ? (
        <Text testID="q-send-error" color={colors.error} accessibilityRole="alert">
          {copyOf('portal.q.error.generic')}
        </Text>
      ) : null}
      <PrimaryButton
        testID="q-send"
        label={copyOf(progress.submittedAt ? 'portal.q.review.sendAgain' : 'portal.q.review.send')}
        disabled={!canSend(progress)}
        loading={busy}
        onPress={onSend}
      />
    </View>
  );
}

/** Sends the questionnaire and reads the review again; an answers-locked refusal shows as the locked review. */
function useSend(api: QuestionnaireApi, reload: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const send = useCallback(async () => {
    setBusy(true);
    setError(undefined);
    try {
      await api.submit();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'generic';
      if (code !== LOCKED) setError(code);
    } finally {
      setBusy(false);
      reload();
    }
  }, [api, reload]);
  return { busy, error, send };
}

/** The review itself: the intro line, sections, the answers (with "Change" while open), the send part and the links. */
function ReviewContent({
  review,
  busy,
  error,
  onSend,
}: Readonly<{
  review: QuestionnaireReview;
  busy: boolean;
  error: string | undefined;
  onSend: () => void;
}>) {
  const copyOf = useCopy();
  const router = useRouter();
  const open = !review.progress.locked;
  const change = useCallback(
    (key: string) => {
      router.push(toHref(`${QUESTIONNAIRE_PATH}?at=${encodeURIComponent(key)}`));
    },
    [router],
  );
  return (
    <View style={{ gap: space.md }} testID="q-review">
      {open ? <Text>{copyOf('portal.q.review.text')}</Text> : null}
      <SectionProgress blocks={review.progress.blocks} />
      <AnswerList
        sections={review.sections}
        currency={review.currency}
        {...(open ? { onChange: change } : {})}
      />
      <SendPart review={review} busy={busy} error={error} onSend={onSend} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        {open && !review.progress.complete ? (
          <LinkButton
            testID="q-continue"
            align="flex-start"
            label={copyOf('portal.q.review.continue')}
            onPress={() => {
              router.push(toHref(QUESTIONNAIRE_PATH));
            }}
          />
        ) : null}
        <LinkButton
          testID="q-later"
          align="flex-start"
          label={copyOf('portal.q.later')}
          onPress={() => {
            router.push(toHref(PORTAL_HOME));
          }}
        />
      </View>
    </View>
  );
}

function ReviewBody({ api }: Readonly<{ api: QuestionnaireApi }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.review(), lang);
  const sending = useSend(api, reload);
  if (state.status === 'error' && state.code === NOT_STARTED) {
    return <Redirect href={toHref(QUESTIONNAIRE_PATH)} />;
  }
  return (
    <FirmFrame scroll title={copyOf('portal.q.review.title')}>
      <LoadGate load={state} onRetry={reload}>
        {(review) => (
          <ReviewContent
            review={review}
            busy={sending.busy}
            error={sending.error}
            onSend={() => {
              void sending.send();
            }}
          />
        )}
      </LoadGate>
    </FirmFrame>
  );
}

function WithHttpApi() {
  return <ReviewBody api={useHttpQuestionnaireApi()} />;
}

/** Her answers by section with "Change" links and "Send to the firm"; read only with the reason once locked (AF57). */
export function QuestionnaireReviewScreen({ api }: Readonly<{ api?: QuestionnaireApi }>) {
  const on = useFlag('portal.questionnaire');
  if (!on) return <Redirect href={toHref(PORTAL_HOME)} />;
  return api ? <ReviewBody api={api} /> : <WithHttpApi />;
}
