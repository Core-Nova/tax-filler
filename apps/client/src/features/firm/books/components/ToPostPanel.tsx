import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { PrimaryButton, Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { formatMoney } from '../../../finish';
import { Section } from '../../components/FileParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { Remark } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { monthLabel, yearOfMonth } from '../../accounting/model/months';
import { useBookCalls, useBooksApi } from '../hooks/useBooks';
import { usePages } from '../hooks/usePages';
import { useStableKey } from '../hooks/useStableKey';
import { canPostPayroll } from '../model/access';
import type { BookDesk, JournalEntry, ProposalRequest, ProposalResult } from '../model/types';
import type { Books } from '../model/workspace';
import { BookNoticeLine, CheckRow, MoreRows } from './BookParts';
import { EntryForm } from './EntryForm';
import { EntryPanel, LinesTable, OriginNotes } from './EntryView';

/** A place entries can be proposed from in this month; without a request the sentence says why there is none. */
interface Source {
  key: 'vat' | 'payroll' | 'depreciation' | 'year';
  request: ProposalRequest | null;
}

/** What the month can propose. Payroll is not named at all to a member who may not read salaries. */
function sourcesOf(desk: BookDesk, month: string, payroll: boolean): Source[] {
  const sources: Source[] = [
    {
      key: 'vat',
      request: desk.vat ? { source: 'vat_entry', vatPeriodId: desk.vat.id } : null,
    },
  ];
  if (payroll && desk.payrollVisible) {
    sources.push({
      key: 'payroll',
      request: desk.payroll ? { source: 'payroll_run', refs: [desk.payroll.id] } : null,
    });
  }
  sources.push({ key: 'depreciation', request: { source: 'depreciation', month } });
  if (month.endsWith('-12')) {
    sources.push({
      key: 'year',
      request: { source: 'year_close', year: Number(yearOfMonth(month)) },
    });
  }
  return sources;
}

/** What came of the last proposal: how many drafts, and what was left out and why. */
function Outcome({ result }: Readonly<{ result: ProposalResult }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const reasons = new Map<string, { text: string; count: number }>();
  for (const { reason } of result.skipped) {
    const known = reasons.get(reason.key);
    reasons.set(reason.key, { text: reason.text[lang], count: (known?.count ?? 0) + 1 });
  }
  return (
    <Remark tone={result.entries.length > 0 ? 'success' : 'info'} testID="books-proposed">
      <Text variant="label" aria-live="polite">
        {copyOf(result.entries.length > 0 ? 'firm.books.post.made' : 'firm.books.post.none', {
          n: String(result.entries.length),
        })}
      </Text>
      {result.skipped.length > 0 ? (
        <View testID="books-skipped" accessibilityRole="list" style={{ gap: space.xs }}>
          <Text variant="caption">
            {copyOf('firm.books.post.skipped', { n: String(result.skipped.length) })}
          </Text>
          {[...reasons].map(([key, { text, count }]) => (
            <View key={key} accessibilityRole="listitem">
              <Text variant="caption">{`• ${text} (${String(count)})`}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Remark>
  );
}

function Proposals({ books, desk }: Readonly<{ books: Books; desk: BookDesk }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { me } = useFirm();
  const calls = useBookCalls();
  const { run } = calls;
  const [result, setResult] = useState<ProposalResult | null>(null);
  const { entityId, month, changed } = books;
  const keyOf = useStableKey();
  const propose = useCallback(
    async (request: ProposalRequest) => {
      setResult(null);
      const done = await run(() =>
        api.propose(entityId, request, keyOf({ request, stamp: books.stamp })),
      );
      if (!done) return;
      setResult(done.value);
      changed();
    },
    [run, api, entityId, keyOf, books.stamp, changed],
  );
  return (
    <Section
      id="books-propose"
      title={copyOf('firm.books.post.sources', { month: monthLabel(month) })}
      note={copyOf('firm.books.post.note')}
    >
      {sourcesOf(desk, month, canPostPayroll(me)).map(({ key, request }) => (
        <View key={key} style={{ gap: space.xs }}>
          {request ? (
            <ChipButton
              testID={`books-propose-${key}`}
              label={copyOf(`firm.books.post.${key}`, { year: yearOfMonth(month) })}
              disabled={calls.busy}
              onPress={() => {
                fire(propose(request));
              }}
            />
          ) : (
            <Text variant="label" testID={`books-propose-none-${key}`}>
              {copyOf(`firm.books.post.${key}.none`)}
            </Text>
          )}
          <Text variant="caption">{copyOf(`firm.books.post.${key}.what`)}</Text>
        </View>
      ))}
      <ChipButton
        testID="books-propose-bank"
        label={copyOf('firm.books.post.bank', { n: String(desk.bankOpen ?? 0) })}
        onPress={() => {
          books.go('bank');
        }}
      />
      {result ? <Outcome result={result} /> : null}
      <BookNoticeLine notice={calls.notice} testID="books-propose-notice" />
    </Section>
  );
}

/** One draft with its lines, its rule and its reasons; ticked, it goes with the others when the person posts. */
function DraftRow({
  books,
  entry,
  ticked,
  onTick,
  onOpen,
}: Readonly<{
  books: Books;
  entry: JournalEntry;
  ticked: boolean;
  onTick: () => void;
  onOpen: () => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { data } = entry;
  const label = `${data.description}, ${formatDate(data.entryDate, lang)}, ${formatMoney(data.total, data.currency, lang)}`;
  return (
    <View
      testID={`books-draft-${entry.id}`}
      style={{
        gap: space.sm,
        paddingVertical: space.md,
        borderBottomWidth: stroke.hairline,
        borderColor: colors.border,
      }}
    >
      {books.writable ? (
        <CheckRow
          testID={`books-draft-tick-${entry.id}`}
          checked={ticked}
          label={label}
          onPress={onTick}
        />
      ) : (
        <Text variant="label">{label}</Text>
      )}
      <LinesTable entry={entry} chart={books.chart} />
      <OriginNotes entry={entry} />
      <View style={{ flexDirection: 'row' }}>
        <ChipButton
          testID={`books-draft-open-${entry.id}`}
          label={copyOf('firm.books.post.open')}
          accessibilityLabel={copyOf('firm.books.post.open.of', { name: data.description })}
          onPress={onOpen}
        />
      </View>
    </View>
  );
}

/** Posts the ticked drafts one after another; the first refusal stops, says why, and leaves the rest as they are. */
function usePostMany(books: Books, drafts: JournalEntry[]) {
  const api = useBooksApi();
  const calls = useBookCalls();
  const { run } = calls;
  const { changed } = books;
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [posted, setPosted] = useState(0);
  const chosen = drafts.filter((entry) => ticked.has(entry.id));
  const tick = useCallback((id: string) => {
    setTicked((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);
  const tickAll = useCallback(() => {
    setTicked((now) => (now.size > 0 ? new Set() : new Set(drafts.map((entry) => entry.id))));
  }, [drafts]);
  const post = useCallback(async () => {
    let count = 0;
    for (const entry of chosen) {
      const done = await run(() => api.move('entries', entry, 'posted'));
      if (!done) break;
      count += 1;
    }
    setPosted(count);
    setTicked(new Set());
    changed();
  }, [chosen, run, api, changed]);
  return { calls, ticked, chosen, tick, tickAll, post, posted };
}

function Drafts({
  books,
  onOpen,
}: Readonly<{ books: Books; onOpen: (entry: JournalEntry) => void }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const pages = usePages(
    (cursor) => api.entries(books.entityId, { status: 'draft' }, cursor),
    `${lang}:${books.entityId}`,
    books.stamp,
  );
  const many = usePostMany(books, pages.items);
  return (
    <Section id="books-drafts" title={copyOf('firm.books.post.drafts')}>
      <LoadGate load={pages.load} onRetry={pages.reload}>
        {(drafts) => (
          <>
            {drafts.length === 0 ? (
              <Text testID="books-drafts-empty">{copyOf('firm.books.post.empty')}</Text>
            ) : null}
            {books.writable && drafts.length > 1 ? (
              <CheckRow
                testID="books-drafts-all"
                checked={many.chosen.length === drafts.length}
                label={copyOf('firm.books.post.all')}
                onPress={many.tickAll}
              />
            ) : null}
            {drafts.map((entry) => (
              <DraftRow
                key={entry.id}
                books={books}
                entry={entry}
                ticked={many.ticked.has(entry.id)}
                onTick={() => {
                  many.tick(entry.id);
                }}
                onOpen={() => {
                  onOpen(entry);
                }}
              />
            ))}
            <MoreRows
              cursor={pages.cursor}
              more={pages.more}
              testID="books-drafts-more"
              onMore={() => {
                fire(pages.loadMore());
              }}
            />
          </>
        )}
      </LoadGate>
      {many.posted > 0 ? (
        <Text aria-live="polite" testID="books-posted">
          {copyOf('firm.books.post.posted', { n: String(many.posted) })}
        </Text>
      ) : null}
      <BookNoticeLine notice={many.calls.notice} testID="books-post-notice" />
      {books.writable && many.chosen.length > 0 ? (
        <PrimaryButton
          testID="books-post-chosen"
          label={copyOf('firm.books.post.go', { n: String(many.chosen.length) })}
          loading={many.calls.busy}
          onPress={() => {
            fire(many.post());
          }}
        />
      ) : null}
    </Section>
  );
}

/** What waits to be posted: proposals from the month's own work, and every draft with its lines, rule and reasons. */
export function ToPostPanel({ books }: Readonly<{ books: Books }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { entityId, month, stamp } = books;
  const [open, setOpen] = useState<{ entry: JournalEntry; edit: boolean } | null>(null);
  const desk = useLoad(
    () => api.desk(entityId, month),
    `${lang}:${entityId}:${month}:${String(stamp)}`,
  );
  const close = useCallback(() => {
    setOpen(null);
  }, []);
  return (
    <ScrollView tabIndex={0} contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}>
      {open?.edit ? (
        <EntryForm books={books} entry={open.entry} onDone={close} onClose={close} />
      ) : null}
      {open && !open.edit ? (
        <Section id="books-draft-open" title={copyOf('firm.books.post.draft')}>
          <EntryPanel
            books={books}
            entry={open.entry}
            onEdit={(entry) => {
              setOpen({ entry, edit: true });
            }}
            onOpen={close}
            onClose={close}
          />
          <ChipButton
            testID="books-draft-close"
            label={copyOf('firm.books.post.back')}
            onPress={close}
          />
        </Section>
      ) : null}
      {open ? null : (
        <>
          {books.writable ? (
            <LoadGate load={desk.state} onRetry={desk.reload}>
              {(data) => <Proposals books={books} desk={data} />}
            </LoadGate>
          ) : null}
          <Drafts
            books={books}
            onOpen={(entry) => {
              setOpen({ entry, edit: false });
            }}
          />
        </>
      )}
    </ScrollView>
  );
}
