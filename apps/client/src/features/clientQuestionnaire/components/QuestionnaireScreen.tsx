import { Redirect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';
import { Card, LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { QuestionRenderer } from '../../../interview/QuestionRenderer';
import { backTarget, localText } from '../../../interview/logic';
import type { AnswerValue } from '../../../interview/types';
import { useColors, useI18n } from '../../../providers';
import { useCopy } from '../../../i18n/useCopy';
import { space } from '../../../theme/tokens';
import { toHref } from '../../../platform';
import { useLoad, type Load } from '../../../api/query/useLoad';
import { useFlag } from '../../flags/useFlag';
import { FirmFrame, LoadGate } from '../../firm/components/FirmParts';
import { QuestionHeading } from '../../questionnaire/components/QuestionHeading';
import type { QuestionnaireApi } from '../api/questionnaireApi';
import { useHttpQuestionnaireApi, useQuestionnaireFlow } from '../hooks/useQuestionnaireFlow';
import {
  PORTAL_HOME,
  REVIEW_PATH,
  lockLineKey,
  sectionOf,
  type LockReason,
  type QuestionnaireInterview,
} from '../model/questionnaire';
import { AnswerList, SectionProgress } from './QuestionnaireParts';

/** The first screen: what the firm will see and for which year, and one button that starts (the sharing is made there). */
function Intro({
  api,
  busy,
  error,
  onStart,
}: Readonly<{
  api: QuestionnaireApi;
  busy: boolean;
  error: string | undefined;
  onStart: (year: number, country: string) => void;
}>) {
  const colors = useColors();
  const copyOf = useCopy();
  const { state, reload } = useLoad(() => api.opening());
  return (
    <LoadGate load={state} onRetry={reload}>
      {(opening) =>
        opening ? (
          <Card>
            <View style={{ gap: space.md }} testID="q-intro">
              <Text variant="title" accessibilityRole="header" aria-level={2}>
                {copyOf('portal.q.intro.title', { year: String(opening.year) })}
              </Text>
              <Text>{copyOf('portal.q.intro.text', { year: String(opening.year) })}</Text>
              <Text testID="q-intro-share">
                {copyOf('portal.q.intro.share', { year: String(opening.year) })}
              </Text>
              {error ? (
                <Text testID="q-start-error" accessibilityRole="alert" color={colors.error}>
                  {copyOf(
                    ['grant_required', 'keys_unavailable'].includes(error)
                      ? `portal.q.error.${error}`
                      : 'portal.q.error.generic',
                  )}
                </Text>
              ) : null}
              <PrimaryButton
                testID="q-start"
                label={copyOf('portal.q.intro.start')}
                loading={busy}
                onPress={() => {
                  onStart(opening.year, opening.country);
                }}
              />
            </View>
          </Card>
        ) : (
          <Text testID="q-no-year">{copyOf('portal.q.intro.noYear')}</Text>
        )
      }
    </LoadGate>
  );
}

/** Locked: her answers read only, with the plain line that says why they cannot change. */
export function LockedAnswers({
  api,
  reason,
}: Readonly<{ api: QuestionnaireApi; reason: LockReason }>) {
  const copyOf = useCopy();
  const { state, reload } = useLoad(() => api.review());
  return (
    <View style={{ gap: space.md }}>
      <Text testID="q-locked" accessibilityRole="alert">
        {copyOf(lockLineKey(reason))}
      </Text>
      <LoadGate load={state} onRetry={reload}>
        {(review) => <AnswerList sections={review.sections} currency={review.currency} />}
      </LoadGate>
    </View>
  );
}

/** One question: the section line and the sections, Back, the question with the self-filing renderer, then the way out. */
function QuestionStep({
  data,
  busy,
  serverError,
  onAnswer,
  onBack,
}: Readonly<{
  data: QuestionnaireInterview;
  busy: boolean;
  serverError: string | undefined;
  onAnswer: (value: AnswerValue) => void;
  onBack: (key: string) => void;
}>) {
  const colors = useColors();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const router = useRouter();
  const { step } = data;
  const question = step.question;
  const section = sectionOf(step.blocks, question?.block);
  const block = step.blocks[section.n - 1];
  const previous = backTarget(step);
  return (
    <View style={{ gap: space.md }} testID="q-step">
      {block ? (
        <Text variant="label" testID="q-section-line">
          {copyOf('portal.q.section', {
            n: String(section.n),
            count: String(section.count),
            title: localText(block.title, lang),
          })}
        </Text>
      ) : null}
      <SectionProgress blocks={step.blocks} />
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('portal.q.saved')}
      </Text>
      {previous !== undefined && question ? (
        <LinkButton
          testID="q-back"
          align="flex-start"
          label={`‹ ${copyOf('common.back')}`}
          accessibilityLabel={copyOf('common.back')}
          onPress={() => {
            onBack(previous);
          }}
        />
      ) : null}
      {question ? (
        <QuestionRenderer
          key={question.key}
          question={question}
          currency={data.case.currency}
          stored={data.currentValue ?? null}
          serverError={serverError}
          busy={busy}
          buttonAt="start"
          header={<QuestionHeading question={question} showAvatar={false} />}
          onSubmit={onAnswer}
        />
      ) : (
        <PrimaryButton
          testID="q-to-review"
          label={copyOf('portal.q.reviewLink')}
          onPress={() => {
            router.push(toHref(REVIEW_PATH));
          }}
        />
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        {question ? (
          <LinkButton
            testID="q-review-link"
            align="flex-start"
            label={copyOf('portal.q.reviewLink')}
            onPress={() => {
              router.push(toHref(REVIEW_PATH));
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

/** Everything but a question: the first screen, the locked answers, or loading and failure. */
function FramedPhase({
  api,
  flow,
}: Readonly<{ api: QuestionnaireApi; flow: ReturnType<typeof useQuestionnaireFlow> }>) {
  const { phase } = flow;
  if (phase.kind === 'intro') {
    return (
      <Intro
        api={api}
        busy={flow.busy}
        error={flow.startError}
        onStart={(year, country) => {
          void flow.start(year, country);
        }}
      />
    );
  }
  if (phase.kind === 'locked') return <LockedAnswers api={api} reason={phase.reason} />;
  const load: Load<null> =
    phase.kind === 'loading' ? { status: 'loading' } : { status: 'error', code: 'generic' };
  return (
    <LoadGate
      load={load}
      onRetry={() => {
        void flow.reload();
      }}
    >
      {() => null}
    </LoadGate>
  );
}

function QuestionnaireBody({
  at,
  api,
}: Readonly<{ at: string | undefined; api: QuestionnaireApi }>) {
  const copyOf = useCopy();
  const flow = useQuestionnaireFlow(api, at);
  const { phase, answer, show } = flow;
  const onAnswer = useCallback(
    (value: AnswerValue) => {
      if (phase.kind === 'question') void answer(phase.data, value);
    },
    [answer, phase],
  );
  if (phase.kind === 'question') {
    return (
      // scroll: the page ends above the portal's bottom tab bar; without it a long list of answers ran under the bar
      <Screen wide scroll>
        <QuestionStep
          data={phase.data}
          busy={flow.busy}
          serverError={flow.serverError}
          onAnswer={onAnswer}
          onBack={(key) => {
            void show(key);
          }}
        />
      </Screen>
    );
  }
  return (
    <FirmFrame title={copyOf('portal.q.title')}>
      <FramedPhase api={api} flow={flow} />
    </FirmFrame>
  );
}

function WithHttpApi({ at }: Readonly<{ at: string | undefined }>) {
  return <QuestionnaireBody at={at} api={useHttpQuestionnaireApi()} />;
}

/**
 * Her questionnaire for the firm (AF57, flag `portal.questionnaire`; off, back to the portal home): the first screen,
 * then section by section with the self-filing question renderer; opening it again continues at the current question.
 */
export function QuestionnaireScreen({
  at,
  api,
}: Readonly<{ at?: string; api?: QuestionnaireApi }>) {
  const on = useFlag('portal.questionnaire');
  if (!on) return <Redirect href={toHref(PORTAL_HOME)} />;
  return api ? <QuestionnaireBody at={at} api={api} /> : <WithHttpApi at={at} />;
}
