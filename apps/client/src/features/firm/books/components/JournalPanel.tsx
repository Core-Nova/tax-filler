import { type ReactElement, useCallback, useDeferredValue, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { Field, LinkButton, PrimaryButton, Tap, Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { StatusChip } from '../../../records/components/PanelParts';
import { useIsPhone } from '../../components/AreaTabs';
import { Caption, ChoiceRow } from '../../components/FileParts';
import { LoadGate } from '../../components/FirmParts';
import { SideSheet } from '../../components/SideSheet';
import { fire } from '../../accounting/hooks/useCalls';
import { plainAmount } from '../../accounting/model/amounts';
import { parseDay } from '../../accounting/model/days';
import { useBookCalls, useBooksApi } from '../hooks/useBooks';
import { usePages } from '../hooks/usePages';
import { accountOf } from '../model/chart';
import { NO_ENTRIES } from '../model/reports';
import type { EntryFilter, JournalEntry, JournalSource } from '../model/types';
import type { Books } from '../model/workspace';
import { AccountField, BookNoticeLine, MoreRows } from './BookParts';
import { EntryForm } from './EntryForm';
import { EntryPanel } from './EntryView';

const SOURCES: JournalSource[] = [
  'manual',
  'import',
  'vat_entry',
  'payroll_run',
  'bank',
  'depreciation',
  'asset_disposal',
  'year_close',
];

/** The filter as the API takes it; a number or a day that is still being typed does not filter yet. */
function asked(filter: EntryFilter, books: Books): Partial<EntryFilter> {
  return {
    status: filter.status,
    source: filter.source,
    q: filter.q.trim(),
    account: accountOf(books.chart, filter.account)?.id ?? '',
    from: parseDay(filter.from) ?? '',
    to: parseDay(filter.to) ?? '',
  };
}

function Filters({
  books,
  filter,
  onFilter,
}: Readonly<{ books: Books; filter: EntryFilter; onFilter: (filter: EntryFilter) => void }>) {
  const copyOf = useCopy();
  const [open, setOpen] = useState(false);
  const set = useCallback(
    (patch: Partial<EntryFilter>) => {
      onFilter({ ...filter, ...patch });
    },
    [filter, onFilter],
  );
  return (
    <View style={{ gap: space.sm }} testID="books-journal-filters">
      <Field
        testID="books-journal-search"
        label={copyOf('firm.books.journal.search')}
        value={filter.q}
        maxLength={100}
        onChangeText={(q) => {
          set({ q });
        }}
      />
      <ChoiceRow
        id="books-journal-status"
        none={copyOf('firm.books.journal.status.all')}
        choices={(['draft', 'posted'] as const).map((value) => ({
          value,
          label: copyOf(`firm.books.journal.status.${value}`),
        }))}
        value={filter.status}
        onChange={(status) => {
          set({ status: status as EntryFilter['status'] });
        }}
      />
      <LinkButton
        align="flex-start"
        testID="books-journal-more-filters"
        label={copyOf(open ? 'firm.books.journal.filters.less' : 'firm.books.journal.filters.more')}
        onPress={() => {
          setOpen((now) => !now);
        }}
      />
      {open ? (
        <>
          <Caption text={copyOf('firm.books.entry.source')} />
          <ChoiceRow
            id="books-journal-source"
            none={copyOf('firm.books.journal.source.all')}
            choices={SOURCES.map((value) => ({
              value,
              label: copyOf(`firm.books.source.${value}`),
            }))}
            value={filter.source}
            onChange={(source) => {
              set({ source: source as EntryFilter['source'] });
            }}
          />
          <AccountField
            id="books-journal-account"
            label={copyOf('firm.books.line.account')}
            chart={books.chart}
            value={filter.account}
            onChange={(account) => {
              set({ account });
            }}
          />
          {(['from', 'to'] as const).map((name) => (
            <Field
              key={name}
              testID={`books-journal-${name}`}
              label={copyOf(`firm.books.journal.${name}`)}
              hint={copyOf('firm.books.day.hint')}
              value={filter[name]}
              onChangeText={(value) => {
                set({ [name]: value });
              }}
              {...(filter[name].trim() && !parseDay(filter[name])
                ? { error: copyOf('firm.books.wrong.date') }
                : {})}
            />
          ))}
        </>
      ) : null}
    </View>
  );
}

function EntryRow({
  entry,
  onOpen,
}: Readonly<{ entry: JournalEntry; onOpen: (entry: JournalEntry) => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { data } = entry;
  const number = data.number
    ? copyOf('firm.books.entry.number', { n: String(data.number) })
    : copyOf('firm.books.entry.noNumber');
  const source = copyOf(`firm.books.source.${data.source}`);
  const about = [formatDate(data.entryDate, lang), number, data.document?.number, source]
    .filter(Boolean)
    .join(' · ');
  return (
    <Tap
      testID={`books-journal-row-${entry.id}`}
      accessibilityRole="button"
      onPress={() => {
        onOpen(entry);
      }}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: space.md,
        paddingVertical: space.sm,
        borderBottomWidth: stroke.hairline,
        borderColor: colors.border,
      }}
    >
      <View style={{ flex: 1, minWidth: 200 }}>
        <Text variant="label" color={colors.brand}>{`${data.description} `}</Text>
        <Text variant="caption" color={colors.textSecondary}>
          {`${about} `}
        </Text>
      </View>
      <Text variant="label">{`${plainAmount(data.total, lang)} ${data.currency} `}</Text>
      <StatusChip status={entry.status} />
      {data.reversedBy ? (
        <Text variant="caption">{copyOf('firm.books.entry.takenBack')}</Text>
      ) : null}
    </Tap>
  );
}

const idOf = (entry: JournalEntry) => entry.id;

function EntryList({
  books,
  header,
  filter,
  onOpen,
}: Readonly<{
  books: Books;
  header: ReactElement;
  filter: EntryFilter;
  onOpen: (entry: JournalEntry) => void;
}>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const wanted = useDeferredValue(JSON.stringify(asked(filter, books)));
  const { load, cursor, more, loadMore, reload } = usePages(
    (at) => api.entries(books.entityId, JSON.parse(wanted) as Partial<EntryFilter>, at),
    `${lang}:${books.entityId}:${wanted}`,
    books.stamp,
  );
  const filtered = Object.values(asked(filter, books)).some(Boolean);
  return (
    <FlatList
      testID="books-journal-list"
      // the list has to scroll with the keyboard also while nothing in it can be pressed (WCAG 2.1.1)
      tabIndex={0}
      style={{ flex: 1 }}
      ListHeaderComponent={header}
      data={load.status === 'ready' ? load.data : []}
      keyExtractor={idOf}
      renderItem={({ item }) => <EntryRow entry={item} onOpen={onOpen} />}
      ListEmptyComponent={
        <LoadGate load={load} onRetry={reload}>
          {() => (
            <Text testID="books-journal-empty">
              {copyOf(filtered ? 'firm.books.empty.filtered' : 'firm.books.journal.empty')}
            </Text>
          )}
        </LoadGate>
      }
      onEndReached={() => {
        fire(loadMore());
      }}
      onEndReachedThreshold={1}
      ListFooterComponent={
        <MoreRows
          cursor={cursor}
          more={more}
          testID="books-journal-more"
          onMore={() => {
            fire(loadMore());
          }}
        />
      }
    />
  );
}

/** What is open in the journal: nothing, an entry to read, or the form (null: a new entry). */
type Open =
  | { kind: 'none' }
  | { kind: 'view'; entry: JournalEntry }
  | { kind: 'form'; entry: JournalEntry | null };

const NONE: Open = { kind: 'none' };

/** The journal of a company: its entries with filters, one entry beside them, and the form for a new or a changed draft. */
export function JournalPanel({ books }: Readonly<{ books: Books }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const phone = useIsPhone();
  const calls = useBookCalls();
  const { run } = calls;
  const [filter, setFilter] = useState<EntryFilter>(NO_ENTRIES);
  const [open, setOpen] = useState<Open>(NONE);
  const close = useCallback(() => {
    setOpen(NONE);
  }, []);
  const view = useCallback((entry: JournalEntry) => {
    setOpen({ kind: 'view', entry });
  }, []);
  const edit = useCallback((entry: JournalEntry) => {
    setOpen({ kind: 'form', entry });
  }, []);
  const openId = useCallback(
    async (id: string) => {
      const found = await run(() => api.entry(id));
      if (found) view(found.value);
    },
    [run, api, view],
  );
  if (open.kind === 'form') {
    return (
      <ScrollView tabIndex={0}>
        <EntryForm
          key={open.entry?.id ?? 'new'}
          books={books}
          entry={open.entry}
          onDone={close}
          onClose={close}
        />
      </ScrollView>
    );
  }
  const panel =
    open.kind === 'view' ? (
      <EntryPanel
        key={`${open.entry.id}:${String(open.entry.version)}`}
        books={books}
        entry={open.entry}
        onEdit={edit}
        onOpen={(id) => {
          fire(openId(id));
        }}
        onClose={close}
      />
    ) : null;
  if (phone && panel) {
    return (
      <ScrollView tabIndex={0} contentContainerStyle={{ gap: space.md }}>
        <LinkButton
          align="flex-start"
          testID="books-entry-back"
          label={copyOf('firm.books.journal.back')}
          onPress={close}
        />
        {panel}
      </ScrollView>
    );
  }
  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      {books.writable ? (
        <PrimaryButton
          testID="books-entry-add"
          label={copyOf('firm.books.entry.new')}
          onPress={() => {
            setOpen({ kind: 'form', entry: null });
          }}
        />
      ) : null}
      <Filters books={books} filter={filter} onFilter={setFilter} />
      <BookNoticeLine notice={calls.notice} testID="books-journal-notice" />
    </View>
  );
  return (
    <View style={{ flex: 1 }}>
      <EntryList books={books} header={header} filter={filter} onOpen={view} />
      {panel && open.kind === 'view' ? (
        <SideSheet
          testID="books-entry-sheet"
          title={
            open.entry.data.number
              ? copyOf('firm.books.entry.number', { n: String(open.entry.data.number) })
              : copyOf('firm.books.entry.noNumber')
          }
          tabs={null}
          onClose={close}
          focusKey={open.entry.id}
        >
          {panel}
        </SideSheet>
      ) : null}
    </View>
  );
}
