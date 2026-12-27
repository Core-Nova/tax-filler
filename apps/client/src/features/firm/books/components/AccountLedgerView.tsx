import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { formatMoney } from '../../../finish';
import { LoadGate } from '../../components/FirmParts';
import { Fact } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { isZero, plainAmount } from '../../accounting/model/amounts';
import { yearOfMonth } from '../../accounting/model/months';
import { useAmounts } from '../hooks/useAmounts';
import { useBookCalls, useBooksApi } from '../hooks/useBooks';
import { yearSpan } from '../model/reports';
import type { AccountLedger, BookAccount, Sides } from '../model/types';
import { BookNoticeLine, MoreRows } from './BookParts';
import { BookTable } from './BookTable';

/** A balance in words: its side and the amount, or that there is none. */
export function useSideText(currency: string): (sides: Sides) => string {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return ({ debit, credit }) => {
    if (isZero(debit) && isZero(credit)) return formatMoney('0.00', currency, lang);
    const side = isZero(debit) ? 'credit' : 'debit';
    const amount = formatMoney(side === 'debit' ? debit : credit, currency, lang);
    return copyOf(`firm.books.side.${side}`, { amount });
  };
}

function LedgerRows({ ledger }: Readonly<{ ledger: AccountLedger }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { blank } = useAmounts();
  return (
    <BookTable
      testID="books-ledger-rows"
      label={copyOf('firm.books.ledger.title', { account: `${ledger.code} ${ledger.name}` })}
      columns={[
        { key: 'date', label: copyOf('firm.books.entry.date'), width: 100 },
        { key: 'number', label: copyOf('firm.books.ledger.number'), width: 70, right: true },
        { key: 'what', label: copyOf('firm.books.entry.description'), width: 220 },
        { key: 'partner', label: copyOf('firm.books.line.partnerName'), width: 160 },
        { key: 'against', label: copyOf('firm.books.ledger.against'), width: 110 },
        { key: 'debit', label: copyOf('firm.books.line.debit'), width: 110, right: true },
        { key: 'credit', label: copyOf('firm.books.line.credit'), width: 110, right: true },
        { key: 'balance', label: copyOf('firm.books.ledger.balance'), width: 120, right: true },
      ]}
      rows={ledger.items.map((row) => ({
        key: `${row.entryId}-${String(row.lineNo)}`,
        cells: {
          date: formatDate(row.date, lang),
          number: String(row.number),
          what: [row.description, row.documentNumber].filter(Boolean).join(', '),
          partner: row.partnerName ?? row.partnerId ?? '',
          against: row.against.join(', '),
          debit: blank(row.debit),
          credit: blank(row.credit),
          balance: plainAmount(row.balance, lang),
        },
      }))}
    />
  );
}

/** The ledger of one account for a year: what it held before, every posted line with the balance after it, and the end. */
export function AccountLedgerView({
  account,
  month,
  stamp,
}: Readonly<{ account: BookAccount; month: string; stamp: number }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { from, to } = yearSpan(yearOfMonth(month));
  const calls = useBookCalls();
  const { run } = calls;
  const question = `${lang}:${account.id}:${from}:${String(stamp)}`;
  const [older, setOlder] = useState<{ question: string; pages: AccountLedger[] }>({
    question,
    pages: [],
  });
  const { state, reload } = useLoad(() => api.ledger(account.id, from, to), question);
  const more = useCallback(
    async (cursor: string) => {
      const done = await run(() => api.ledger(account.id, from, to, cursor));
      if (done) {
        setOlder((now) => ({
          question,
          pages: [...(now.question === question ? now.pages : []), done.value],
        }));
      }
    },
    [run, api, account.id, from, to, question],
  );
  const pages = older.question === question ? older.pages : [];
  return (
    <LoadGate load={state} onRetry={reload}>
      {(first) => {
        const ledger = { ...first, items: [first, ...pages].flatMap((page) => page.items) };
        const cursor = (pages.at(-1) ?? first).nextCursor;
        return (
          <View style={{ gap: space.sm }} testID="books-ledger">
            <Text variant="label" accessibilityRole="header" aria-level={3}>
              {copyOf('firm.books.ledger.year', { year: yearOfMonth(month) })}
            </Text>
            <LedgerSides ledger={first} />
            {ledger.items.length === 0 ? (
              <Text testID="books-ledger-empty">{copyOf('firm.books.ledger.empty')}</Text>
            ) : (
              <LedgerRows ledger={ledger} />
            )}
            <MoreRows
              cursor={cursor}
              more={calls.busy ? 'loading' : 'idle'}
              testID="books-ledger-more"
              onMore={() => {
                if (cursor) fire(more(cursor));
              }}
            />
            <BookNoticeLine notice={calls.notice} testID="books-ledger-notice" />
          </View>
        );
      }}
    </LoadGate>
  );
}

function LedgerSides({ ledger }: Readonly<{ ledger: AccountLedger }>) {
  const copyOf = useCopy();
  const sideText = useSideText(ledger.currency);
  const { money } = useAmounts();
  return (
    <>
      <Fact label={copyOf('firm.books.ledger.opening')} value={sideText(ledger.opening)} />
      <Fact
        label={copyOf('firm.books.ledger.turnover')}
        value={copyOf('firm.books.ledger.both', {
          debit: money(ledger.turnover.debit, ledger.currency),
          credit: money(ledger.turnover.credit, ledger.currency),
        })}
      />
      <Fact
        label={copyOf('firm.books.ledger.closing')}
        value={sideText(ledger.closing)}
        testID="books-ledger-closing"
      />
    </>
  );
}
