import type { ObligationQuestion } from '@taxfiller/api-types';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useContentWidth, useInFrame } from '../../../components/contentWidth';
import { LinkButton, Screen, Text } from '../../../components/ui';
import { sofiaDay } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useAuth } from '../../../providers';
import { breakpoints } from '../../../theme/tokens';
import type { PackRef } from '../api/obligationQueries';
import { useObligationPack } from '../hooks/useObligationPack';
import { useObligationsOn } from '../hooks/useObligationsOn';
import { useProfile } from '../hooks/useProfile';
import { PageStateView } from './PageStateView';
import { ProfileGroups } from './ProfileGroups';
import { QuestionPage } from './QuestionPage';
import { ResultPage } from './ResultPage';

/** The desktop frame, or as much room as it leaves: the questions stand in groups instead of one at a time. */
function useGrouped(): boolean {
  const inFrame = useInFrame();
  return useContentWidth() >= breakpoints.desktop || inFrame;
}

/** The profile, then the result; a question opened from the result is always shown alone. */
function ObligationsPage({
  pack,
  questions,
  asOf,
  onLeave,
}: Readonly<{
  pack: PackRef;
  questions: ObligationQuestion[];
  asOf: string;
  onLeave: () => void;
}>) {
  const profile = useProfile(pack, questions);
  const grouped = useGrouped();
  const { view } = profile;
  const question =
    view.page === 'question' ? profile.asked.find((q) => q.key === view.key) : undefined;
  if (view.page === 'result' || !question) {
    return (
      <ResultPage
        pack={pack}
        questions={questions}
        profile={profile}
        asOf={asOf}
        onLeave={onLeave}
      />
    );
  }
  if (grouped && !view.edit) {
    return <ProfileGroups year={pack.year} questions={questions} profile={profile} />;
  }
  return (
    <QuestionPage
      key={question.key}
      question={question}
      questions={questions}
      profile={profile}
      onLeave={onLeave}
    />
  );
}

function ObligationsView({ now }: Readonly<{ now: () => Date }>) {
  const router = useRouter();
  const copyOf = useCopy();
  const { state, retry } = useObligationPack();
  const [asOf] = useState(() => sofiaDay(now()));
  const onLeave = useCallback(() => {
    router.replace('/');
  }, [router]);
  if (state.status === 'ready') {
    return (
      <ObligationsPage
        pack={state.pack}
        questions={state.questions.questions}
        asOf={asOf}
        onLeave={onLeave}
      />
    );
  }
  return (
    <Screen scroll>
      <LinkButton
        testID="obligation-home"
        align="flex-start"
        label={`‹ ${copyOf('obligations.home')}`}
        accessibilityLabel={copyOf('obligations.home')}
        onPress={onLeave}
      />
      <Text variant="question" accessibilityRole="header" testID="obligations-title">
        {copyOf('obligations.title')}
      </Text>
      <PageStateView status={state.status} onRetry={retry} />
    </Screen>
  );
}

const systemNow = () => new Date();

/**
 * "My obligations" (TX20): for a signed-in person while the flag `portal.obligations` is on; otherwise the route goes
 * back to the start. The flag only hides the page: tax-engine answers 404 while it is off.
 */
export function ObligationsScreen({ now = systemNow }: Readonly<{ now?: () => Date }>) {
  const { state } = useAuth();
  const router = useRouter();
  const on = useObligationsOn();
  const closed = state.status === 'signedOut' || (state.status === 'signedIn' && !on);
  useEffect(() => {
    if (closed) router.replace('/');
  }, [closed, router]);
  return state.status === 'signedIn' && on ? <ObligationsView now={now} /> : null;
}
