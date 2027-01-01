import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { newIdempotencyKey } from '../../../../api/retryPolicy';
import { useLoad } from '../../../../api/query/useLoad';
import { Field, SecondaryButton, Tap, Text } from '../../../../components/ui';
import { sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { toHref } from '../../../../platform';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { formatMoney } from '../../../finish';
import { useFlag } from '../../../flags/useFlag';
import { StatusChip } from '../../../records/components/PanelParts';
import { Section } from '../../components/FileParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { can } from '../../model/more';
import { CorporateNoticeLine } from './CorporateParts';
import { fire } from '../../accounting/hooks/useCalls';
import { useCorporateApi, useCorporateCalls } from '../hooks/useCorporateApi';
import type { CorporateYear, CorporateYearPage } from '../model/types';
import { yearToFile } from '../model/year';

const yearHref = (id: string) => `/firm/corporate/${encodeURIComponent(id)}`;

/** What the year comes to so far, in one sentence. */
function YearResult({ year }: Readonly<{ year: CorporateYear }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { computed } = year.data;
  if (!computed) return <Text variant="caption">{copyOf('firm.corp.notComputed')}</Text>;
  const amount = formatMoney(computed.totalDue, computed.currency, lang);
  const remark = computed.blocked ? 'firm.corp.years.blocked' : 'firm.corp.stale';
  return (
    <>
      <Text variant="label">{`${copyOf('firm.corp.totalDue', { amount })} `}</Text>
      {computed.blocked || computed.stale ? (
        <Text variant="caption" color={colors.warning}>
          {copyOf(remark)}
        </Text>
      ) : null}
    </>
  );
}

function YearRow({ year, onOpen }: Readonly<{ year: CorporateYear; onOpen: () => void }>) {
  const colors = useColors();
  return (
    <View
      accessibilityRole="listitem"
      style={{ borderTopWidth: stroke.hairline, borderColor: colors.border }}
    >
      <Tap
        testID={`corp-year-${String(year.data.taxYear)}`}
        accessibilityRole="link"
        onPress={onOpen}
        style={{ gap: space.xs, paddingVertical: space.md }}
      >
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignItems: 'center' }}
        >
          <Text variant="answer" color={colors.brand}>
            {`${String(year.data.taxYear)} `}
          </Text>
          <StatusChip status={year.status} />
        </View>
        <YearResult year={year} />
      </Tap>
    </View>
  );
}

/** Opens a tax year; the one whose return is due next is filled in. */
function OpenYear({ entityId }: Readonly<{ entityId: string }>) {
  const api = useCorporateApi();
  const copyOf = useCopy();
  const router = useRouter();
  const calls = useCorporateCalls();
  const { run } = calls;
  const [typed, setTyped] = useState(() => String(yearToFile(sofiaDay(new Date()))));
  const [wrong, setWrong] = useState(false);
  const open = useCallback(async () => {
    const valid = /^20\d{2}$/.test(typed.trim());
    setWrong(!valid);
    if (!valid) return;
    const done = await run(() => api.open(entityId, Number(typed.trim()), newIdempotencyKey()));
    if (done) router.push(toHref(yearHref(done.value.id)));
  }, [typed, run, api, entityId, router]);
  return (
    <View style={{ gap: space.sm }} testID="corp-open-year">
      <Field
        testID="corp-open-year-field"
        label={copyOf('firm.corp.years.field')}
        value={typed}
        onChangeText={setTyped}
        onSubmitEditing={() => {
          fire(open());
        }}
        {...(wrong ? { error: copyOf('firm.corp.years.wrong') } : {})}
      />
      <SecondaryButton
        testID="corp-open-year-go"
        label={copyOf('firm.corp.years.open')}
        disabled={calls.busy}
        onPress={() => {
          fire(open());
        }}
      />
      <CorporateNoticeLine notice={calls.notice} testID="corp-open-year-notice" />
    </View>
  );
}

/** The years under the first page, read when asked for. */
function useOlder(entityId: string) {
  const api = useCorporateApi();
  const calls = useCorporateCalls();
  const { run } = calls;
  const [pages, setPages] = useState<CorporateYearPage[]>([]);
  const more = useCallback(
    async (cursor: string) => {
      const done = await run(() => api.years(entityId, cursor));
      if (done) setPages((now) => [...now, done.value]);
    },
    [run, api, entityId],
  );
  return { pages, more, calls };
}

function YearsCard({ entityId }: Readonly<{ entityId: string }>) {
  const api = useCorporateApi();
  const copyOf = useCopy();
  const router = useRouter();
  const { me } = useFirm();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.years(entityId), `${lang}:${entityId}`);
  const older = useOlder(entityId);
  return (
    <Section
      id="corp-years"
      title={copyOf('firm.corp.title')}
      note={copyOf('firm.corp.notSubmitted')}
    >
      <LoadGate load={state} onRetry={reload}>
        {(first) => {
          const items = [first, ...older.pages].flatMap((page) => page.items);
          const cursor = (older.pages.at(-1) ?? first).nextCursor;
          return (
            <View style={{ gap: space.md }}>
              {items.length === 0 ? (
                <Text testID="corp-years-empty">{copyOf('firm.corp.years.empty')}</Text>
              ) : (
                <View accessibilityRole="list">
                  {items.map((year) => (
                    <YearRow
                      key={year.id}
                      year={year}
                      onOpen={() => {
                        router.push(toHref(yearHref(year.id)));
                      }}
                    />
                  ))}
                </View>
              )}
              {cursor ? (
                <ChipButton
                  testID="corp-years-more"
                  label={copyOf('firm.corp.years.older')}
                  disabled={older.calls.busy}
                  onPress={() => {
                    fire(older.more(cursor));
                  }}
                />
              ) : null}
              <CorporateNoticeLine notice={older.calls.notice} testID="corp-years-notice" />
              {can(me, 'accounting.write') ? <OpenYear entityId={entityId} /> : null}
            </View>
          );
        }}
      </LoadGate>
    </Section>
  );
}

/** The company tax years of a company on the client's Accounting tab; nothing while the firm does not use them. */
export function CorporateYearsCard(props: Readonly<{ entityId: string }>) {
  return useFlag('firm.corporate_tax') ? <YearsCard {...props} /> : null;
}
