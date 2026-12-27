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
import { Fact } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { monthLabel } from '../../accounting/model/months';
import { useAmounts } from '../hooks/useAmounts';
import { useBookCalls, useBooksApi } from '../hooks/useBooks';
import { useStableKey } from '../hooks/useStableKey';
import type { BookDesk } from '../model/types';
import type { Books } from '../model/workspace';
import { BookNoticeLine } from './BookParts';
import { PeriodMoves } from './PeriodMoves';
import { Checklist, PeriodFacts, PeriodHistory } from './PeriodParts';

/** Where the month stands: how much waits, and what stops it. A number nobody could read is said, never shown as zero. */
function Standing({ books, desk }: Readonly<{ books: Books; desk: BookDesk }>) {
  const copyOf = useCopy();
  const { count } = useAmounts();
  const { month, checklist } = desk;
  return (
    <Section
      id="books-month"
      title={copyOf('firm.books.month.title', { month: monthLabel(books.month) })}
    >
      {month ? (
        <StatusChip status={month.status} />
      ) : (
        <Text testID="books-month-none">{copyOf('firm.books.month.none')}</Text>
      )}
      <Fact
        testID="books-month-drafts"
        label={copyOf('firm.books.month.drafts')}
        value={count(desk.drafts)}
      />
      <Fact
        testID="books-month-bank"
        label={copyOf('firm.books.month.bank')}
        value={count(desk.bankOpen)}
      />
      {month ? <PeriodFacts period={month} /> : null}
      {checklist ? <Checklist items={checklist} onGo={books.go} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <ChipButton
          testID="books-month-post"
          label={copyOf('firm.books.go.post')}
          onPress={() => {
            books.go('post');
          }}
        />
        <ChipButton
          testID="books-month-journal"
          label={copyOf('firm.books.go.journal')}
          onPress={() => {
            books.go('journal');
          }}
        />
      </View>
    </Section>
  );
}

function OpenMonth({ books }: Readonly<{ books: Books }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const calls = useBookCalls();
  const keyOf = useStableKey();
  const { run } = calls;
  const { entityId, month, changed } = books;
  const open = useCallback(async () => {
    const key = keyOf({ entityId, month });
    if (await run(() => api.openMonth(entityId, month, key))) changed();
  }, [run, api, entityId, month, keyOf, changed]);
  return (
    <Section
      id="books-open-month"
      title={copyOf('firm.books.month.open')}
      note={copyOf('firm.books.month.open.what')}
    >
      <PrimaryButton
        testID="books-open-month-go"
        label={copyOf('firm.books.month.open.go', { month: monthLabel(month) })}
        loading={calls.busy}
        onPress={() => {
          fire(open());
        }}
      />
      <BookNoticeLine notice={calls.notice} testID="books-open-month-notice" />
    </Section>
  );
}

/** One month of the books: what waits, the checklist, the second person, the close, and what happened to it. */
export function MonthPanel({ books }: Readonly<{ books: Books }>) {
  const api = useBooksApi();
  const { lang } = useI18n();
  const { entityId, month, stamp } = books;
  const { state, reload } = useLoad(
    () => api.desk(entityId, month),
    `${lang}:${entityId}:${month}:${String(stamp)}`,
  );
  return (
    <ScrollView tabIndex={0} contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}>
      <LoadGate load={state} onRetry={reload}>
        {(desk) => (
          <>
            <Standing books={books} desk={desk} />
            {desk.month ? (
              <>
                <PeriodMoves
                  key={desk.month.version}
                  kind="months"
                  period={desk.month}
                  onChanged={books.changed}
                />
                <PeriodHistory kind="months" period={desk.month} />
              </>
            ) : null}
            {!desk.month && books.writable ? <OpenMonth books={books} /> : null}
          </>
        )}
      </LoadGate>
    </ScrollView>
  );
}
