import { Redirect } from 'expo-router';
import { View } from 'react-native';
import { Card, PrimaryButton, Text } from '../../../components/ui';
import { sofiaDay } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useLoad } from '../../../api/query/useLoad';
import { useFlag } from '../../flags/useFlag';
import { FirmFrame, LoadGate } from '../../firm/components/FirmParts';
import { usePortalRequestChanged } from '../../portal';
import type { ReturnApi } from '../api/returnApi';
import { useHttpReturnApi } from '../hooks/useReturnApi';
import { PORTAL_HOME, canApprove, lacks, type ReturnView } from '../model/returnSummary';
import { ApproveBlock, PaidNote, QuestionBlock } from './ReturnActions';
import { AfterFiling, HoldNote, SummaryCard } from './ReturnParts';

const NOT_FOUND = 'return_not_found';

/** A part that did not answer: said plainly, with "try again". */
function Missing({ part, onRetry }: Readonly<{ part: string; onRetry: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <Card>
      <View style={{ gap: space.sm }} testID={`rs-missing-${part}`}>
        <Text color={colors.textSecondary} accessibilityRole="alert">
          {copyOf(`portal.rs.missing.${part}`)}
        </Text>
        <PrimaryButton
          testID={`rs-retry-${part}`}
          label={copyOf('firm.partialRetry')}
          onPress={onRetry}
        />
      </View>
    </Card>
  );
}

function StatusLine({ view }: Readonly<{ view: ReturnView }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const status = view.job?.status ?? 'preparing';
  return (
    <Text testID="rs-status" color={colors.textSecondary}>
      {copyOf(`portal.rs.status.${status}`, { year: String(view.taxYear) })}
    </Text>
  );
}

function ReturnContent({
  api,
  view,
  reload,
}: Readonly<{ api: ReturnApi; view: ReturnView; reload: () => void }>) {
  const today = sofiaDay(new Date());
  const filed = view.job?.status === 'filed';
  return (
    <View style={{ gap: space.md }} testID="rs-view">
      <StatusLine view={view} />
      <HoldNote view={view} />
      {lacks(view, 'job') ? <Missing part="job" onRetry={reload} /> : null}
      {view.summary ? <SummaryCard summary={view.summary} /> : null}
      {lacks(view, 'summary') ? <Missing part="summary" onRetry={reload} /> : null}
      {filed ? <AfterFiling view={view} /> : null}
      {lacks(view, 'payment') ? <Missing part="payment" onRetry={reload} /> : null}
      {canApprove(view) ? <ApproveBlock api={api} view={view} onDone={reload} /> : null}
      {filed ? null : <QuestionBlock api={api} />}
      {view.pay ? <PaidNote api={api} view={view} today={today} onDone={reload} /> : null}
    </View>
  );
}

function ReturnBody({ api }: Readonly<{ api: ReturnApi }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.view(), lang);
  usePortalRequestChanged(reload);
  const none = state.status === 'error' && state.code === NOT_FOUND;
  return (
    <FirmFrame scroll title={copyOf('portal.rs.title')}>
      {none ? (
        <Text testID="rs-none">{copyOf('portal.rs.none.text')}</Text>
      ) : (
        <LoadGate load={state} onRetry={reload}>
          {(view) => <ReturnContent api={api} view={view} reload={reload} />}
        </LoadGate>
      )}
    </FirmFrame>
  );
}

function WithHttpApi() {
  return <ReturnBody api={useHttpReturnApi()} />;
}

/** Her return: the plain summary, approval, what to pay or the refund, her note (AF60, flag `portal.return_summary`). */
export function ReturnSummaryScreen({ api }: Readonly<{ api?: ReturnApi }>) {
  const on = useFlag('portal.return_summary');
  if (!on) return <Redirect href={toHref(PORTAL_HOME)} />;
  return api ? <ReturnBody api={api} /> : <WithHttpApi />;
}
