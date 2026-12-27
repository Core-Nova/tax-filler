import type { AdvanceTaxLayout } from '@taxfiller/api-types';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { PageState } from '../../../components/PageState';
import { Screen, Text } from '../../../components/ui';
import { sofiaDay } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useAuth } from '../../../providers';
import type { PackRef } from '../api/advanceTaxQueries';
import { useAdvanceTaxPack } from '../hooks/useAdvanceTaxPack';
import { useAdvanceTaxOn } from '../hooks/useAdvanceTaxWays';
import { useCalculator } from '../hooks/useCalculator';
import { FormPage } from './FormPage';
import { HomeLink } from './HomeLink';
import { IncomePage } from './IncomePage';
import { ResultPage } from './ResultPage';

/** The form, one income of it, or the result. */
function CalculatorPage({
  pack,
  layout,
  today,
  onLeave,
}: Readonly<{ pack: PackRef; layout: AdvanceTaxLayout; today: string; onLeave: () => void }>) {
  const calculator = useCalculator(pack, layout, today);
  const { view } = calculator;
  if (view.page === 'income') {
    return <IncomePage calculator={calculator} quarter={view.quarter} id={view.id} />;
  }
  if (view.page === 'result') return <ResultPage calculator={calculator} input={view.input} />;
  return <FormPage calculator={calculator} onLeave={onLeave} />;
}

function AdvanceTaxView({ now }: Readonly<{ now: () => Date }>) {
  const router = useRouter();
  const copyOf = useCopy();
  const { state, retry } = useAdvanceTaxPack();
  const [today] = useState(() => sofiaDay(now()));
  const onLeave = useCallback(() => {
    router.replace('/');
  }, [router]);
  if (state.status === 'ready') {
    return (
      <CalculatorPage pack={state.pack} layout={state.layout} today={today} onLeave={onLeave} />
    );
  }
  const texts = {
    unavailable: copyOf('advanceTax.unavailable'),
    offline: copyOf('advanceTax.offline'),
    failed: copyOf('advanceTax.loadFailed'),
  };
  return (
    <Screen scroll>
      <HomeLink onLeave={onLeave} />
      <Text variant="question" accessibilityRole="header" testID="advance-tax-title">
        {copyOf('advanceTax.title')}
      </Text>
      <PageState name="advance-tax" status={state.status} texts={texts} onRetry={retry} />
    </Screen>
  );
}

const systemNow = () => new Date();

/**
 * The quarterly advance tax of a person (TX23): for a signed-in person while the flag `portal.advance_tax` is on; otherwise the
 * route goes back to the start. The flag only hides the page: tax-engine answers 404 while it is off.
 */
export function AdvanceTaxScreen({ now = systemNow }: Readonly<{ now?: () => Date }>) {
  const { state } = useAuth();
  const router = useRouter();
  const on = useAdvanceTaxOn();
  const closed = state.status === 'signedOut' || (state.status === 'signedIn' && !on);
  useEffect(() => {
    if (closed) router.replace('/');
  }, [closed, router]);
  return state.status === 'signedIn' && on ? <AdvanceTaxView now={now} /> : null;
}
