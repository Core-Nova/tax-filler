import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { newIdempotencyKey } from '../../../../api/retryPolicy';
import { Tap, Text } from '../../../../components/ui';
import { sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { toHref } from '../../../../platform';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { StatusChip } from '../../../records/components/PanelParts';
import { OpenMonthForm } from '../../accounting/components/OpenMonthForm';
import { DueText } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { isLate, monthLabel } from '../../accounting/model/months';
import { Section } from '../../components/FileParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { usePayrollApi, usePayrollCalls } from '../hooks/usePayroll';
import { canWritePayroll } from '../model/access';
import { blockersOf, missingKey } from '../model/checks';
import type { MonthItem, MonthList } from '../model/types';
import { runHref } from './PayrollFirmScreen';
import { PayrollNoticeLine, useMoney } from './PayrollParts';

/** Why the month cannot go on, in words. */
function BlockedBy({ item }: Readonly<{ item: MonthItem }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { state } = item;
  if (!state) return null;
  const lines = state.missing
    .filter((m) => m.blocking)
    .map((m) => copyOf(missingKey(m.code), { n: String(m.count) }));
  if (state.blockingFindings > 0) {
    lines.push(copyOf('firm.payroll.months.findings', { n: String(state.blockingFindings) }));
  }
  return (
    <>
      {blockersOf(state) > 0 ? (
        <Text variant="caption" color={colors.error} testID={`payroll-month-blocked-${item.id}`}>
          {`${copyOf('firm.vat.finding.blocks')}: ${lines.join(' ')}`}
        </Text>
      ) : null}
      {state.stale ? (
        <Text variant="caption" color={colors.warning}>
          {copyOf('firm.payroll.stale.short')}
        </Text>
      ) : null}
    </>
  );
}

function MonthRow({ item, onOpen }: Readonly<{ item: MonthItem; onOpen: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { totals, currency } = item;
  const money = useMoney(currency ?? '');
  return (
    <View
      accessibilityRole="listitem"
      style={{ borderTopWidth: stroke.hairline, borderColor: colors.border }}
    >
      <Tap
        testID={`payroll-month-${item.period}`}
        accessibilityRole="link"
        onPress={onOpen}
        style={{ gap: space.xs, paddingVertical: space.md }}
      >
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignItems: 'center' }}
        >
          <Text variant="answer" color={colors.brand}>{`${monthLabel(item.period)} `}</Text>
          <StatusChip status={item.status} />
          <DueText
            due={item.due}
            late={isLate(item.due, item.status.key, sofiaDay(new Date()))}
            testID={`payroll-month-due-${item.period}`}
          />
        </View>
        <Text variant="caption">
          {totals
            ? copyOf('firm.payroll.months.totals', {
                n: String(totals.people),
                net: money(totals.net),
                cost: money(totals.employerCost),
              })
            : copyOf('firm.payroll.months.notComputed')}
        </Text>
        <BlockedBy item={item} />
      </Tap>
    </View>
  );
}

function OpenMonth({ entityId }: Readonly<{ entityId: string }>) {
  const api = usePayrollApi();
  const router = useRouter();
  const calls = usePayrollCalls();
  const { run } = calls;
  const open = useCallback(
    async (month: string) => {
      const done = await run(() => api.openRun(entityId, month, newIdempotencyKey()));
      if (done) router.push(toHref(runHref(done.value.id)));
    },
    [run, api, entityId, router],
  );
  return (
    <OpenMonthForm
      scope="payroll"
      busy={calls.busy}
      onOpen={(month) => {
        fire(open(month));
      }}
    >
      <PayrollNoticeLine notice={calls.notice} testID="payroll-open-month-notice" />
    </OpenMonthForm>
  );
}

/** The months under the first page, read when asked for. */
function useOlder(entityId: string) {
  const api = usePayrollApi();
  const calls = usePayrollCalls();
  const { run } = calls;
  const [pages, setPages] = useState<MonthList[]>([]);
  const more = useCallback(
    async (cursor: string) => {
      const done = await run(() => api.months(entityId, cursor));
      if (done) setPages((now) => [...now, done.value]);
    },
    [run, api, entityId],
  );
  return { pages, more, calls };
}

/** The payroll months of an employer, newest first: state, first deadline, totals and what stops each. */
export function RunsCard({ entityId }: Readonly<{ entityId: string }>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const router = useRouter();
  const { me } = useFirm();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.months(entityId), `${lang}:${entityId}`);
  const older = useOlder(entityId);
  return (
    <Section
      id="payroll-months"
      title={copyOf('firm.payroll.months.title')}
      note={copyOf('firm.payroll.notSubmitted')}
    >
      <LoadGate load={state} onRetry={reload}>
        {(first) => {
          const items = [first, ...older.pages].flatMap((page) => page.items);
          const cursor = (older.pages.at(-1) ?? first).nextCursor;
          return (
            <View style={{ gap: space.md }}>
              {items.length === 0 ? (
                <Text testID="payroll-months-empty">{copyOf('firm.payroll.months.empty')}</Text>
              ) : (
                <View accessibilityRole="list">
                  {items.map((item) => (
                    <MonthRow
                      key={item.id}
                      item={item}
                      onOpen={() => {
                        router.push(toHref(runHref(item.id)));
                      }}
                    />
                  ))}
                </View>
              )}
              {cursor ? (
                <ChipButton
                  testID="payroll-months-more"
                  label={copyOf('firm.vat.months.older')}
                  disabled={older.calls.busy}
                  onPress={() => {
                    fire(older.more(cursor));
                  }}
                />
              ) : null}
              <PayrollNoticeLine notice={older.calls.notice} testID="payroll-months-notice" />
              {canWritePayroll(me) ? <OpenMonth entityId={entityId} /> : null}
            </View>
          );
        }}
      </LoadGate>
    </Section>
  );
}
