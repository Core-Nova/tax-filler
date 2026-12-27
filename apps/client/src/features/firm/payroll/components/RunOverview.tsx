import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';
import { DangerAction } from '../../../../components/ConfirmDialog';
import { LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../../components/ui';
import { formatDate, formatDateTime } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { toHref } from '../../../../platform';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { MonthMovesCard, type MoveFields } from '../../accounting/components/MonthMovesCard';
import { Fact, Remark } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { canEdit, type MoveInput, type OfferedMove } from '../../accounting/model/monthMoves';
import { Section } from '../../components/FileParts';
import { useFirm } from '../../hooks/FirmProvider';
import { useDirectory } from '../../hooks/useDirectory';
import { clientTabHref } from '../../model/clientTabs';
import { usePayrollApi, usePayrollCalls } from '../hooks/usePayroll';
import { PAYROLL_PERMISSIONS } from '../model/access';
import { checksCount } from '../model/checks';
import type { RunWork } from '../model/sections';
import { PayrollNoticeLine, useWordOf } from './PayrollParts';
import { RunSettings } from './RunSettings';
import { AccountList, TotalsList } from './Totals';

const FIELDS: MoveFields = { file: ['incomingNumber', 'filedOn'] };
const KIND = { scope: 'payroll', fields: FIELDS } as const;

type WorkProps = Readonly<{ work: RunWork }>;

/** What stops the month, or that nothing does. */
function Blockers({ work }: WorkProps) {
  const copyOf = useCopy();
  const n = String(checksCount(work.view));
  if (n === '0') {
    return <Text testID="payroll-no-blockers">{copyOf('firm.payroll.blockers.none')}</Text>;
  }
  return (
    <Remark tone="error" testID="payroll-blockers">
      <Text>{copyOf('firm.payroll.blockers', { n })}</Text>
      <LinkButton
        align="flex-start"
        testID="payroll-to-checks"
        label={copyOf('firm.payroll.blockers.go')}
        onPress={() => {
          work.go({ section: 'checks' });
        }}
      />
    </Remark>
  );
}

/** The computation: when it was made, whether it is still true, and the button that makes it again. */
function Compute({ work, editable }: WorkProps & { readonly editable: boolean }) {
  const { view, layout, reload } = work;
  const { run: month, stale } = view;
  const { computed } = month.data;
  const api = usePayrollApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { memberName } = useDirectory();
  const calls = usePayrollCalls();
  const { run } = calls;
  const compute = useCallback(async () => {
    const done = await run(() => api.compute(month.id, month.version));
    if (done) reload();
  }, [run, api, month.id, month.version, reload]);
  const needed = !computed || stale;
  const Button = needed ? PrimaryButton : SecondaryButton;
  return (
    <>
      {computed ? (
        <Fact
          label={copyOf('firm.payroll.computed')}
          value={`${formatDateTime(computed.at, lang)}, ${memberName(computed.by)}`}
        />
      ) : (
        <Text testID="payroll-not-computed">{copyOf('firm.payroll.notComputed')}</Text>
      )}
      {computed && stale ? (
        <Remark tone="warning" testID="payroll-stale">
          <Text variant="label">{copyOf('firm.payroll.stale')}</Text>
        </Remark>
      ) : null}
      {editable ? (
        <Button
          testID="payroll-compute"
          label={copyOf(computed ? 'firm.payroll.compute.again' : 'firm.payroll.compute')}
          disabled={calls.busy}
          onPress={() => {
            fire(compute());
          }}
        />
      ) : null}
      <PayrollNoticeLine
        notice={calls.notice}
        rules={{ findings: view.findings, layout }}
        onReload={reload}
        testID="payroll-compute-notice"
      />
    </>
  );
}

/** Who did each step of the month and when. */
function StepFacts({ work }: WorkProps) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { memberName } = useDirectory();
  const { checked, approved, closed, filed, reopenReason } = work.view.run.data;
  return (
    <>
      {Object.entries({ checked, approved, closed }).map(([name, step]) =>
        step ? (
          <Fact
            key={name}
            label={copyOf(`firm.payroll.did.${name}`)}
            value={`${memberName(step.by)}, ${formatDate(step.at, lang)}`}
          />
        ) : null,
      )}
      {filed ? (
        <Fact
          label={copyOf('firm.payroll.did.filed')}
          value={`${filed.incomingNumber}, ${formatDate(filed.date, lang)}`}
        />
      ) : null}
      {reopenReason ? (
        <Fact label={copyOf('firm.payroll.did.reopened')} value={reopenReason} />
      ) : null}
    </>
  );
}

function Moves({ work }: WorkProps) {
  const { view, layout, reload } = work;
  const { run: month, findings } = view;
  const api = usePayrollApi();
  const calls = usePayrollCalls();
  const { run } = calls;
  const wordOf = useWordOf({ findings, layout });
  const move = useCallback(
    async (offered: OfferedMove, input: MoveInput) => {
      const done = await run(() => api.moveRun(month.id, offered.to, input, month.version));
      if (done) reload();
    },
    [run, api, month.id, month.version, reload],
  );
  return (
    <MonthMovesCard
      key={month.version}
      kind={KIND}
      month={month}
      permissions={PAYROLL_PERMISSIONS}
      busy={calls.busy}
      notice={calls.notice}
      wordOf={wordOf}
      onMove={(offered, input) => {
        fire(move(offered, input));
      }}
      onReload={reload}
    />
  );
}

/** Deletes a month opened by mistake; the service offers it only while the month was never closed. */
function DeleteMonth({ work }: WorkProps) {
  const { run: month } = work.view;
  const api = usePayrollApi();
  const copyOf = useCopy();
  const router = useRouter();
  const calls = usePayrollCalls();
  const { run } = calls;
  const { clientId, entityId } = month.data;
  const remove = useCallback(async () => {
    const done = await run(() => api.remove('runs', month.id, month.version));
    if (done) router.replace(toHref(clientTabHref(clientId, 'accounting', entityId)));
  }, [run, api, month.id, month.version, router, clientId, entityId]);
  if (!month.actions.some((a) => a.kind === 'delete')) return null;
  return (
    <>
      <DangerAction
        compact
        testID="payroll-run-delete"
        label={copyOf('firm.payroll.delete')}
        message={copyOf('firm.payroll.delete.what')}
        disabled={calls.busy}
        onConfirm={() => {
          fire(remove());
        }}
      />
      <PayrollNoticeLine notice={calls.notice} testID="payroll-delete-notice" />
    </>
  );
}

/** The first section: the totals, what stops the month, its settings and what can be done with it now. */
export function RunOverview({ work }: WorkProps) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const { view, go, reload } = work;
  const { run } = view;
  const { computed } = run.data;
  const editable = canEdit(run, me, PAYROLL_PERMISSIONS);
  return (
    <View style={{ gap: space.md }}>
      <Section id="payroll-summary" title={copyOf('firm.payroll.summary')}>
        {computed ? <TotalsList totals={computed.totals} currency={computed.currency} /> : null}
        <Compute work={work} editable={editable} />
        <Blockers work={work} />
        {view.hasCorrection ? (
          <LinkButton
            align="flex-start"
            testID="payroll-to-correction"
            label={copyOf('firm.payroll.correction.go')}
            onPress={() => {
              go({ section: 'declarations' });
            }}
          />
        ) : null}
        <StepFacts work={work} />
      </Section>
      {computed ? (
        <Section
          id="payroll-funds"
          title={copyOf('firm.payroll.funds')}
          note={copyOf('firm.payroll.funds.note')}
        >
          <AccountList accounts={computed.totals.accounts} currency={computed.currency} />
        </Section>
      ) : null}
      <Moves work={work} />
      <RunSettings key={run.version} run={run} editable={editable} onChanged={reload} />
      <DeleteMonth work={work} />
    </View>
  );
}
