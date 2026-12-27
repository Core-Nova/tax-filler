import { type ReactNode, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { Field, Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { canPrint, printHide, printPage, printSection, printThePage } from '../../../../web/print';
import { Section } from '../../components/FileParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { SheetTabBar } from '../../components/SideSheet';
import { Fact, Remark } from '../../accounting/components/Parts';
import { isZero } from '../../accounting/model/amounts';
import { monthLabel, yearOfMonth } from '../../accounting/model/months';
import { useAmounts } from '../hooks/useAmounts';
import { useBooksApi } from '../hooks/useBooks';
import { parseMonth } from '../model/assetDraft';
import { BANDS, lastDay, partnerKey, partnersBySide } from '../model/reports';
import type { OpenItems, PartnerItems, Sides, TrialBalance, YearFigures } from '../model/types';
import type { Books } from '../model/workspace';
import { NoteLines } from './BookParts';
import { BookTable } from './BookTable';

const REPORTS = ['trial', 'open', 'figures'] as const;
type Report = (typeof REPORTS)[number];

const SIDES = ['opening', 'turnover', 'closing'] as const;

/** The six amounts of a row of the trial balance, by column. */
function sideCells(
  row: Record<(typeof SIDES)[number], Sides>,
  amount: (value: string) => string,
): Record<string, string> {
  return Object.fromEntries(
    SIDES.flatMap((name) => [
      [`${name}Debit`, amount(row[name].debit)],
      [`${name}Credit`, amount(row[name].credit)],
    ]),
  );
}

function TrialTable({ balance }: Readonly<{ balance: TrialBalance }>) {
  const copyOf = useCopy();
  const { blank, plain } = useAmounts();
  return (
    <BookTable
      testID="books-trial-rows"
      label={copyOf('firm.books.report.trial')}
      columns={[
        { key: 'account', label: copyOf('firm.books.line.account'), width: 260 },
        ...SIDES.flatMap((name) =>
          (['debit', 'credit'] as const).map((side) => ({
            key: `${name}${side === 'debit' ? 'Debit' : 'Credit'}`,
            label: copyOf(`firm.books.report.${name}.${side}`),
            width: 125,
            right: true,
          })),
        ),
      ]}
      rows={[
        ...balance.rows.map((row) => ({
          key: row.code,
          cells: { account: `${row.code} ${row.name}`, ...sideCells(row, blank) },
        })),
        {
          key: 'total',
          strong: true,
          cells: { account: copyOf('firm.books.report.total'), ...sideCells(balance, plain) },
        },
      ]}
    />
  );
}

/** The trial balance of a range of months; a balance that does not balance is said first. */
function TrialReport({ books }: Readonly<{ books: Books }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const [from, setFrom] = useState(() => monthLabel(books.month));
  const [to, setTo] = useState(() => monthLabel(books.month));
  const [first, last] = [parseMonth(from), parseMonth(to)];
  const span = first && last && first <= last ? { from: first, to: last } : null;
  return (
    <>
      <View {...printHide} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        {(
          [
            ['from', from, setFrom, first],
            ['to', to, setTo, last],
          ] as const
        ).map(([name, value, set, parsed]) => (
          <View key={name} style={{ flexGrow: 1, flexBasis: 160 }}>
            <Field
              testID={`books-trial-${name}`}
              label={copyOf(`firm.books.report.month.${name}`)}
              hint={copyOf('firm.books.month.hint')}
              value={value}
              onChangeText={set}
              {...(parsed ? {} : { error: copyOf('firm.books.wrong.month') })}
            />
          </View>
        ))}
      </View>
      {span ? (
        <Loaded
          load={() => api.trialBalance(books.entityId, span.from, span.to)}
          loadKey={`${lang}:${books.entityId}:${span.from}:${span.to}:${String(books.stamp)}`}
        >
          {(balance) => (
            <View style={{ gap: space.sm }} testID="books-trial">
              <Text variant="label">
                {copyOf('firm.books.report.span', {
                  from: monthLabel(balance.from),
                  to: monthLabel(balance.to),
                  currency: balance.currency,
                })}
              </Text>
              {balance.balanced ? null : (
                <Remark tone="error" testID="books-trial-uneven">
                  <Text variant="label">{copyOf('firm.books.report.uneven')}</Text>
                </Remark>
              )}
              {balance.rows.length === 0 ? (
                <Text testID="books-trial-empty">{copyOf('firm.books.report.empty')}</Text>
              ) : (
                <TrialTable balance={balance} />
              )}
            </View>
          )}
        </Loaded>
      ) : null}
      {first && last && !span ? (
        <Text accessibilityRole="alert">{copyOf('firm.books.report.backwards')}</Text>
      ) : null}
    </>
  );
}

function Loaded<T>({
  load,
  loadKey,
  children,
}: Readonly<{ load: () => Promise<T>; loadKey: string; children: (data: T) => ReactNode }>) {
  const { state, reload } = useLoad(load, loadKey);
  return (
    <LoadGate load={state} onRetry={reload}>
      {children}
    </LoadGate>
  );
}

/** What the company owes comes with a minus; its side is said in words, so the amount is shown without it. */
const unsigned = (amount: string): string => amount.replace('-', '');

/** What one partner owes or is owed: the total by age, then each document. */
function Partner({ partner, currency }: Readonly<{ partner: PartnerItems; currency: string }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { plain, money } = useAmounts();
  const name = partner.partnerName ?? partner.partnerId ?? copyOf('firm.books.report.noPartner');
  const ages = BANDS.filter((band) => !isZero(partner.bands[band])).map((band) => {
    const age = copyOf(`firm.books.band.${band}`);
    return `${age}: ${plain(unsigned(partner.bands[band] ?? ''))}`;
  });
  return (
    <View {...printSection} style={{ gap: space.xs }}>
      <Text variant="label" accessibilityRole="header" aria-level={4}>
        {`${name}: ${money(unsigned(partner.total), currency)}`}
      </Text>
      <Text variant="caption">{ages.join(' · ')}</Text>
      <BookTable
        testID={`books-open-${partnerKey(partner)}`}
        label={copyOf('firm.books.report.itemsOf', { name })}
        columns={[
          { key: 'document', label: copyOf('firm.books.entry.document'), width: 160 },
          { key: 'date', label: copyOf('firm.books.entry.date'), width: 110 },
          { key: 'due', label: copyOf('firm.books.line.dueOn'), width: 110 },
          { key: 'amount', label: copyOf('firm.books.report.amount'), width: 120, right: true },
          { key: 'left', label: copyOf('firm.books.report.left'), width: 120, right: true },
          { key: 'age', label: copyOf('firm.books.report.age'), width: 160 },
        ]}
        rows={partner.items.map((item) => ({
          key: `${item.entryId}-${String(item.lineNo)}`,
          cells: {
            document: item.documentNumber ?? item.accountCode,
            date: formatDate(item.date, lang),
            due: item.dueOn ? formatDate(item.dueOn, lang) : '',
            amount: plain(unsigned(item.amount)),
            left: plain(unsigned(item.remaining)),
            age: item.band ? copyOf(`firm.books.band.${item.band}`) : '',
          },
        }))}
      />
    </View>
  );
}

const SIDES_OF_DEBT = ['receivable', 'payable'] as const;

function OpenReport({ data }: Readonly<{ data: OpenItems }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { money } = useAmounts();
  const sides = partnersBySide(data);
  return (
    <View style={{ gap: space.md }} testID="books-open-items">
      <Text variant="label">
        {copyOf('firm.books.report.asOf', { date: formatDate(data.asOf, lang) })}
      </Text>
      {SIDES_OF_DEBT.map((side) => (
        <View key={side} style={{ gap: space.sm }}>
          <Text variant="answer" accessibilityRole="header" aria-level={3}>
            {copyOf(`firm.books.report.${side}`, {
              amount: money(unsigned(data[side]), data.currency),
            })}
          </Text>
          {sides[side].length === 0 ? (
            <Text variant="caption">{copyOf(`firm.books.report.${side}.none`)}</Text>
          ) : (
            sides[side].map((partner) => (
              <Partner key={partnerKey(partner)} partner={partner} currency={data.currency} />
            ))
          )}
        </View>
      ))}
    </View>
  );
}

const FIGURES = ['income', 'expense', 'result', 'assets', 'liabilities', 'equity'] as const;

function YearReport({ data }: Readonly<{ data: YearFigures }>) {
  const copyOf = useCopy();
  const { money } = useAmounts();
  return (
    <View style={{ gap: space.sm }} testID="books-figures">
      <Text variant="label">{copyOf('firm.books.report.ofYear', { year: String(data.year) })}</Text>
      {FIGURES.map((name) => (
        <Fact
          key={name}
          testID={`books-figure-${name}`}
          label={copyOf(`firm.books.figure.${name}`)}
          value={money(data[name], data.currency)}
        />
      ))}
      <Text variant="caption">
        {copyOf(data.resultCarried ? 'firm.books.report.carried' : 'firm.books.report.notCarried')}
      </Text>
      <Fact
        label={copyOf('firm.books.figure.depreciation')}
        value={money(data.depreciation.accounting, data.currency)}
      />
      <Fact
        label={copyOf('firm.books.figure.taxDepreciation')}
        value={money(data.depreciation.tax, data.currency)}
      />
      {data.depreciation.notChecked.length > 0 ? (
        <Remark tone="warning" testID="books-figures-unchecked">
          <Text variant="label">{copyOf('firm.books.notChecked')}</Text>
          <NoteLines notes={data.depreciation.notChecked} testID="books-figures-notes" />
        </Remark>
      ) : null}
      {data.tags.length > 0 ? (
        <Text variant="label" accessibilityRole="header" aria-level={3}>
          {copyOf('firm.books.report.tags')}
        </Text>
      ) : null}
      {data.tags.map(({ tag, amount, accounts }) => {
        const name = copyOf(`firm.books.tag.${tag}`);
        return (
          <Fact
            key={tag}
            label={`${name} (${accounts.join(', ')})`}
            value={money(amount, data.currency)}
          />
        );
      })}
    </View>
  );
}

/** The reports of a company's books: trial balance, open items by partner and age, the figures of the year; each prints. */
export function ReportsPanel({ books }: Readonly<{ books: Books }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const [report, setReport] = useState<Report>('trial');
  const { entityId, month, stamp } = books;
  const key = `${lang}:${entityId}:${month}:${String(stamp)}`;
  return (
    <ScrollView tabIndex={0} contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}>
      <View {...printHide} style={{ gap: space.md }}>
        <SheetTabBar
          label={copyOf('firm.books.section.reports')}
          selected={report}
          onSelect={(next) => {
            setReport(REPORTS.find((r) => r === next) ?? 'trial');
          }}
          tabs={REPORTS.map((name) => ({ key: name, label: copyOf(`firm.books.report.${name}`) }))}
        />
        {canPrint ? (
          <View style={{ flexDirection: 'row' }}>
            <ChipButton
              testID="books-print"
              label={copyOf('firm.books.report.print')}
              onPress={printThePage}
            />
          </View>
        ) : null}
      </View>
      <View {...printPage}>
        <Section id={`books-report-${report}`} title={copyOf(`firm.books.report.${report}`)}>
          {report === 'trial' ? <TrialReport books={books} /> : null}
          {report === 'open' ? (
            <Loaded load={() => api.openItems(entityId, lastDay(month))} loadKey={key}>
              {(data) => <OpenReport data={data} />}
            </Loaded>
          ) : null}
          {report === 'figures' ? (
            <Loaded load={() => api.yearFigures(entityId, yearOfMonth(month))} loadKey={key}>
              {(data) => <YearReport data={data} />}
            </Loaded>
          ) : null}
        </Section>
      </View>
    </ScrollView>
  );
}
