import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { newIdempotencyKey } from '../../../../api/retryPolicy';
import { useLoad } from '../../../../api/query/useLoad';
import { Tap, Text } from '../../../../components/ui';
import { sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { toHref } from '../../../../platform';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { StatusChip } from '../../../records/components/PanelParts';
import { Section } from '../../components/FileParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { can } from '../../model/more';
import { useAccountingApi } from '../hooks/useAccountingApi';
import { fire } from '../../accounting/hooks/useCalls';
import { useVatCalls } from '../hooks/useVatCalls';
import { isLate, monthLabel } from '../../accounting/model/months';
import { blockersOf, missingKey } from '../model/months';
import type { VatMonthItem, VatMonthList } from '../model/types';
import { OutcomeLine } from './ReturnPanel';
import { OpenMonthForm } from '../../accounting/components/OpenMonthForm';
import { DueText } from '../../accounting/components/Parts';
import { VatNoticeLine } from './VatParts';

export const monthHref = (id: string) => `/firm/vat/${encodeURIComponent(id)}`;

/** Why the month cannot be filed, in words: what is missing and how many findings block it. */
function BlockedBy({ item }: Readonly<{ item: VatMonthItem }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { result } = item;
  if (!result) return <Text variant="caption">{copyOf('firm.vat.months.noResult')}</Text>;
  if (result.engineProblem) {
    return <Text variant="caption">{copyOf('firm.vat.engine.failed')}</Text>;
  }
  if (blockersOf(result) === 0) return null;
  const lines = result.missing
    .filter((m) => m.blocking)
    .map((m) => copyOf(missingKey(m.code), { n: String(m.count) }));
  if (result.blockingFindings > 0) {
    lines.push(copyOf('firm.vat.months.findings', { n: String(result.blockingFindings) }));
  }
  return (
    <View testID={`vat-month-blocked-${item.id}`}>
      <Text variant="caption" color={colors.error}>
        {`${copyOf('firm.vat.finding.blocks')}: ${lines.join(' ')}`}
      </Text>
    </View>
  );
}

function MonthRow({ item, onOpen }: Readonly<{ item: VatMonthItem; onOpen: () => void }>) {
  const colors = useColors();
  const today = sofiaDay(new Date());
  return (
    <View
      accessibilityRole="listitem"
      style={{ borderTopWidth: stroke.hairline, borderColor: colors.border }}
    >
      <Tap
        testID={`vat-month-${item.period}`}
        accessibilityRole="link"
        onPress={onOpen}
        style={{ gap: space.xs, paddingVertical: space.md }}
      >
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignItems: 'center' }}
        >
          <Text variant="answer" color={colors.brand}>
            {`${monthLabel(item.period)} `}
          </Text>
          <StatusChip status={item.status} />
          <DueText due={item.due} late={isLate(item.due, item.status.key, today)} />
        </View>
        {item.result?.outcome && item.result.currency ? (
          <OutcomeLine outcome={item.result.outcome} currency={item.result.currency} />
        ) : null}
        <BlockedBy item={item} />
      </Tap>
    </View>
  );
}

/** Opens a month; one before the registration is refused by the service. */
function OpenMonth({ entityId }: Readonly<{ entityId: string }>) {
  const api = useAccountingApi();
  const router = useRouter();
  const calls = useVatCalls();
  const { run } = calls;
  const open = useCallback(
    async (month: string) => {
      const done = await run(() => api.openPeriod(entityId, month, newIdempotencyKey()));
      if (done) router.push(toHref(monthHref(done.value.id)));
    },
    [run, api, entityId, router],
  );
  return (
    <OpenMonthForm
      scope="vat"
      busy={calls.busy}
      onOpen={(month) => {
        fire(open(month));
      }}
    >
      <VatNoticeLine notice={calls.notice} testID="vat-open-month-notice" />
    </OpenMonthForm>
  );
}

/** The months under the first page, read when asked for. */
function useOlder(entityId: string) {
  const api = useAccountingApi();
  const calls = useVatCalls();
  const { run } = calls;
  const [pages, setPages] = useState<VatMonthList[]>([]);
  const more = useCallback(
    async (cursor: string) => {
      const done = await run(() => api.months(entityId, cursor));
      if (done) setPages((now) => [...now, done.value]);
    },
    [run, api, entityId],
  );
  return { pages, more, calls };
}

/** The VAT months of a company, newest first: state, last day, result and what stops each. */
export function VatMonthsCard({ entityId }: Readonly<{ entityId: string }>) {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const router = useRouter();
  const { me } = useFirm();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.months(entityId), `${lang}:${entityId}`);
  const older = useOlder(entityId);
  return (
    <Section
      id="vat-months"
      title={copyOf('firm.vat.months.title')}
      note={copyOf('firm.vat.notSubmitted')}
    >
      <LoadGate load={state} onRetry={reload}>
        {(first) => {
          const items = [first, ...older.pages].flatMap((page) => page.items);
          const cursor = (older.pages.at(-1) ?? first).nextCursor;
          return (
            <View style={{ gap: space.md }}>
              {items.length === 0 ? (
                <Text testID="vat-months-empty">{copyOf('firm.vat.months.empty')}</Text>
              ) : (
                <View accessibilityRole="list">
                  {items.map((item) => (
                    <MonthRow
                      key={item.id}
                      item={item}
                      onOpen={() => {
                        router.push(toHref(monthHref(item.id)));
                      }}
                    />
                  ))}
                </View>
              )}
              {cursor ? (
                <ChipButton
                  testID="vat-months-more"
                  label={copyOf('firm.vat.months.older')}
                  disabled={older.calls.busy}
                  onPress={() => {
                    fire(older.more(cursor));
                  }}
                />
              ) : null}
              <VatNoticeLine notice={older.calls.notice} testID="vat-months-notice" />
              {can(me, 'accounting.write') ? <OpenMonth entityId={entityId} /> : null}
            </View>
          );
        }}
      </LoadGate>
    </Section>
  );
}
