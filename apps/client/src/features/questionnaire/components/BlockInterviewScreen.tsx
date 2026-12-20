import { useCallback } from 'react';
import { type Href, useRouter } from 'expo-router';
import { isSupportedSchema } from '../../../interview/logic';
import { useBlockPage } from '../hooks/useBlockPage';
import { interviewPath } from '../model/routing';
import { BlockPageScreen } from './BlockPageScreen';
import { LoadFailed, Loading, UpdateApp } from './InterviewStates';
import { OutcomeScreen } from './OutcomeScreen';
import { SectionBreakGate } from './SectionBreakGate';
import { SectionDoneScreen } from './SectionDoneScreen';

/** To the page of the question named: from an end screen, or from a done stage of the stage list. */
function goBackTo(router: ReturnType<typeof useRouter>, at: string | undefined): void {
  if (at) router.push(interviewPath(at) as Href);
}

/**
 * Desktop /interview/<key> with a whole block per page. The end of the interview (an outcome,
 * or "all answered") looks the same as on a phone; a question the server shows without a page
 * (an old server) falls back to an error, never to client-side rules.
 */
export function BlockInterviewScreen({ routeKey }: { routeKey: string | undefined }) {
  const router = useRouter();
  const block = useBlockPage(routeKey);
  const { load, data } = block;
  const home = useCallback(() => router.replace('/'), [router]);

  if (load.status === 'loading') return <Loading />;
  if (load.status === 'error' || !data) {
    const code = load.status === 'error' ? load.code : 'generic';
    return <LoadFailed code={code} onRetry={() => void block.reload()} onHome={home} />;
  }
  const { step } = data;
  if (!isSupportedSchema(step)) return <UpdateApp onHome={home} />;
  if (!step.question && step.outcome) {
    return (
      <OutcomeScreen
        step={step}
        outcome={step.outcome}
        onChangeAnswer={(key) => goBackTo(router, key)}
        onHome={home}
      />
    );
  }
  if (!step.question) {
    return (
      <SectionDoneScreen step={step} onContinue={() => router.replace('/documents' as Href)} />
    );
  }
  if (!step.page)
    return <LoadFailed code="generic" onRetry={() => void block.reload()} onHome={home} />;
  return (
    <SectionBreakGate
      step={step}
      question={step.question}
      answered={step.question.key in step.page.values}
      caseId={data.case.id}
      currency={data.case.currency}
    >
      <BlockPageScreen
        step={step}
        page={step.page}
        caseId={data.case.id}
        onOpenQuestion={(key) => goBackTo(router, key)}
        currency={data.case.currency}
        {...(data.case.country ? { country: data.case.country } : {})}
        busyKeys={block.busyKeys}
        errors={block.errors}
        pageError={block.pageError}
        navigating={block.navigating}
        onAnswer={block.answer}
        onNext={() => void block.next()}
        onBack={() => void block.back()}
        onHome={home}
      />
    </SectionBreakGate>
  );
}
