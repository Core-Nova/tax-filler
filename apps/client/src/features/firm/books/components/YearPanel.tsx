import { useCallback } from 'react';
import { ScrollView, View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { PrimaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { StatusChip } from '../../../records/components/PanelParts';
import { Section } from '../../components/FileParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { fire } from '../../accounting/hooks/useCalls';
import { yearOfMonth } from '../../accounting/model/months';
import { useBookCalls, useBooksApi } from '../hooks/useBooks';
import { useStableKey } from '../hooks/useStableKey';
import { type Section as Place, isConfirmation } from '../model/places';
import type { BookPeriod, PeriodView } from '../model/types';
import type { Books } from '../model/workspace';
import { BookNoticeLine, CheckRow } from './BookParts';
import { PeriodMoves } from './PeriodMoves';
import { Checklist, PeriodFacts, PeriodHistory } from './PeriodParts';

/** The points of the yearly checklist nobody can compute: a person says each was done. */
const CONFIRMATIONS = [
  'confirm_inventory',
  'confirm_balances',
  'confirm_receivables',
  'confirm_provisions',
  'confirm_currency',
  'confirm_cut_off',
  'confirm_unpaid_fees',
  'confirm_private_use',
  'confirm_tax_plan',
  'confirm_losses',
];

function Confirmations({ books, view }: Readonly<{ books: Books; view: PeriodView }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const calls = useBookCalls();
  const { run } = calls;
  const { period, checklist } = view;
  const { changed, writable } = books;
  const ticked = period.data.confirmed.filter(isConfirmation);
  const toggle = useCallback(
    async (point: string) => {
      const before = period.data.confirmed.filter(isConfirmation);
      const without = before.filter((p) => p !== point);
      const confirmed = without.length < before.length ? without : [...before, point];
      if (await run(() => api.edit<BookPeriod>('years', period, { confirmed }))) changed();
    },
    [period, run, api, changed],
  );
  return (
    <Section
      id="books-confirmations"
      title={copyOf('firm.books.year.confirm')}
      note={copyOf('firm.books.year.confirm.what')}
    >
      {CONFIRMATIONS.map((point) => (
        <CheckRow
          key={point}
          testID={`books-${point}`}
          checked={ticked.includes(point)}
          label={
            checklist.find((item) => item.point.key === point)?.point.text[lang] ??
            copyOf(`firm.books.point.${point}`)
          }
          disabled={!writable || calls.busy || period.status.key !== 'open'}
          onPress={() => {
            fire(toggle(point));
          }}
        />
      ))}
      <BookNoticeLine notice={calls.notice} onReload={changed} testID="books-confirm-notice" />
    </Section>
  );
}

function OpenYear({ books, year }: Readonly<{ books: Books; year: string }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const calls = useBookCalls();
  const keyOf = useStableKey();
  const { run } = calls;
  const { entityId, changed, writable } = books;
  const open = useCallback(async () => {
    const key = keyOf({ entityId, year });
    if (await run(() => api.openYear(entityId, Number(year), key))) changed();
  }, [run, api, entityId, year, keyOf, changed]);
  return (
    <Section
      id="books-open-year"
      title={copyOf('firm.books.year.title', { year })}
      note={copyOf('firm.books.year.open.what')}
    >
      <Text testID="books-year-none">{copyOf('firm.books.year.none')}</Text>
      {writable ? (
        <PrimaryButton
          testID="books-open-year-go"
          label={copyOf('firm.books.year.open.go', { year })}
          loading={calls.busy}
          onPress={() => {
            fire(open());
          }}
        />
      ) : null}
      <BookNoticeLine notice={calls.notice} testID="books-open-year-notice" />
    </Section>
  );
}

function YearDesk({
  books,
  view,
  year,
}: Readonly<{ books: Books; view: PeriodView; year: string }>) {
  const copyOf = useCopy();
  const { period, checklist } = view;
  const { go, changed } = books;
  // what is proposed for a year belongs to its last month
  const onGo = useCallback(
    (section: Place) => {
      go(section, section === 'post' ? `${year}-12` : undefined);
    },
    [go, year],
  );
  return (
    <>
      <Section id="books-year" title={copyOf('firm.books.year.title', { year })}>
        <StatusChip status={period.status} />
        <PeriodFacts period={period} />
        <Checklist items={checklist} onGo={onGo} />
        <View style={{ flexDirection: 'row' }}>
          <ChipButton
            testID="books-year-carry"
            label={copyOf('firm.books.year.carry')}
            onPress={() => {
              onGo('post');
            }}
          />
        </View>
      </Section>
      <Confirmations books={books} view={view} />
      <PeriodMoves key={period.version} kind="years" period={period} onChanged={changed} />
      <PeriodHistory kind="years" period={period} />
    </>
  );
}

/** One year of the books: its checklist, what a person confirms, the second person, the close and its history. */
export function YearPanel({ books }: Readonly<{ books: Books }>) {
  const api = useBooksApi();
  const { lang } = useI18n();
  const { entityId, month, stamp } = books;
  const year = yearOfMonth(month);
  const { state, reload } = useLoad(
    async () => {
      const { items } = await api.years(entityId);
      const period = items.find((item) => item.data.period === year);
      return period ? await api.periodView('years', period.id) : null;
    },
    `${lang}:${entityId}:${year}:${String(stamp)}`,
  );
  return (
    <ScrollView tabIndex={0} contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}>
      <LoadGate load={state} onRetry={reload}>
        {(view) =>
          view ? (
            <YearDesk books={books} view={view} year={year} />
          ) : (
            <OpenYear books={books} year={year} />
          )
        }
      </LoadGate>
    </ScrollView>
  );
}
