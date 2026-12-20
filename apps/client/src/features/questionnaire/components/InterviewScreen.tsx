import { useCallback } from 'react';
import { type Href, useRouter } from 'expo-router';
import { useWindowDimensions } from 'react-native';
import { isSupportedSchema } from '../../../interview/logic';
import type { InterviewResponse } from '../../../interview/types';
import { HealthConsentGate } from '../../account';
import { useFlag } from '../../flags/useFlag';
import { usesBlockPage } from '../model/blockPage';
import { type Load, useInterviewStep } from '../hooks/useInterviewStep';
import { BlockInterviewScreen } from './BlockInterviewScreen';
import { Loading, LoadFailed, UpdateApp } from './InterviewStates';
import { OutcomeScreen } from './OutcomeScreen';
import { QuestionScreen } from './QuestionScreen';
import { SectionBreakGate } from './SectionBreakGate';
import { SectionDoneScreen } from './SectionDoneScreen';

function failureOf(load: Load, data: InterviewResponse | null): string | undefined {
  if (load.status === 'error') return load.code;
  return data ? undefined : 'generic';
}

/**
 * The screen behind /interview/<key>. Desktop widths (with the flag on) show a whole block per
 * page; every other width, and the flag off, shows one question per screen.
 */
export function InterviewScreen({ routeKey }: { routeKey: string | undefined }) {
  const { width } = useWindowDimensions();
  const blockPage = useFlag('questionnaire.desktop_block_page');
  return usesBlockPage(width, blockPage) ? (
    <BlockInterviewScreen routeKey={routeKey} />
  ) : (
    <QuestionPerScreen routeKey={routeKey} />
  );
}

/**
 * One question per screen: loads the step the server gives for that address and
 * shows a question, an outcome screen, the "all answered" screen, or a load, error or update state.
 */
function QuestionPerScreen({ routeKey }: { routeKey: string | undefined }) {
  const router = useRouter();
  const step = useInterviewStep(routeKey);
  const { load, data, busy, serverError, reload, submit, goBack, goTo } = step;
  const home = useCallback(() => router.replace('/'), [router]);

  if (load.status === 'loading') return <Loading />;
  const failure = failureOf(load, data);
  if (failure || !data)
    return <LoadFailed code={failure ?? 'generic'} onRetry={() => void reload()} onHome={home} />;
  if (!isSupportedSchema(data.step)) return <UpdateApp onHome={home} />;
  const question = data.step.question;
  if (!question && data.step.outcome) {
    return (
      <OutcomeScreen
        step={data.step}
        outcome={data.step.outcome}
        onChangeAnswer={(key) => void goTo(key)}
        onHome={home}
      />
    );
  }
  if (!question) {
    return (
      <SectionDoneScreen step={data.step} onContinue={() => router.replace('/documents' as Href)} />
    );
  }
  return (
    <SectionBreakGate
      step={data.step}
      question={question}
      answered={data.currentValue !== null && data.currentValue !== undefined}
      caseId={data.case.id}
      currency={data.case.currency}
    >
      <HealthConsentGate
        question={question}
        country={data.case.country}
        serverError={serverError}
        layout="screen"
        onDecline={(none) => (none === null ? void goBack() : void submit(none))}
      >
        {(shownError) => (
          <QuestionScreen
            step={data.step}
            question={question}
            currency={data.case.currency}
            caseId={data.case.id}
            onOpenQuestion={(key) => void goTo(key)}
            stored={step.pendingValue ?? data.currentValue}
            busy={busy}
            serverError={shownError}
            saveState={step.saveState}
            onRetrySave={() => void step.retrySave()}
            onSubmit={(v) => void submit(v)}
            onGoBack={() => void goBack()}
            onHome={home}
          />
        )}
      </HealthConsentGate>
    </SectionBreakGate>
  );
}
