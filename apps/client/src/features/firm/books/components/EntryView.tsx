import { useCallback } from 'react';
import { View } from 'react-native';
import { DangerAction } from '../../../../components/ConfirmDialog';
import { PrimaryButton, SecondaryButton, Text } from '../../../../components/ui';
import { formatDate, formatDateTime } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { formatMoney } from '../../../finish';
import { StatusChip } from '../../../records/components/PanelParts';
import { ChipButton } from '../../components/FirmParts';
import { useDirectory } from '../../hooks/useDirectory';
import { Fact, Remark } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { useAmounts } from '../hooks/useAmounts';
import { useBookCalls, useBooksApi } from '../hooks/useBooks';
import { nameOf } from '../model/chart';
import type { BookAccount, JournalEntry, JournalLine } from '../model/types';
import type { Books } from '../model/workspace';
import { BookNoticeLine, NoteLines } from './BookParts';
import { BookTable } from './BookTable';
import { DatedAction } from './DatedAction';

const partnerOf = (line: JournalLine): string =>
  [line.partnerName, line.partnerId].filter(Boolean).join(', ');

/** The lines of an entry to read: number and name of the account, the amount on its side and the partner. */
export function LinesTable({
  entry,
  chart,
}: Readonly<{ entry: JournalEntry; chart: BookAccount[] }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { blank } = useAmounts();
  return (
    <BookTable
      testID={`books-lines-${entry.id}`}
      label={copyOf('firm.books.entry.lines')}
      columns={[
        { key: 'account', label: copyOf('firm.books.line.account'), width: 200 },
        { key: 'debit', label: copyOf('firm.books.line.debit'), width: 110, right: true },
        { key: 'credit', label: copyOf('firm.books.line.credit'), width: 110, right: true },
        { key: 'partner', label: copyOf('firm.books.line.partnerName'), width: 180 },
        { key: 'due', label: copyOf('firm.books.line.dueOn'), width: 110 },
        { key: 'note', label: copyOf('firm.books.line.note'), width: 160 },
      ]}
      rows={entry.data.lines.map((line, i) => {
        const account = chart.find((a) => a.id === line.accountId);
        return {
          key: String(i + 1),
          cells: {
            account: `${line.accountCode} ${account ? nameOf(account, lang) : ''}`.trim(),
            debit: blank(line.debit),
            credit: blank(line.credit),
            partner: partnerOf(line),
            due: line.dueOn ? formatDate(line.dueOn, lang) : '',
            note: line.note ?? '',
          },
        };
      })}
    />
  );
}

/** Where an entry comes from: the rule that made it and why it looks as it does. */
export function OriginNotes({ entry }: Readonly<{ entry: JournalEntry }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { origin, source } = entry.data;
  return (
    <View style={{ gap: space.xs }} testID={`books-origin-${entry.id}`}>
      <Fact
        label={copyOf('firm.books.entry.source')}
        value={copyOf(`firm.books.source.${source}`)}
      />
      {origin?.ruleName ? (
        <Fact label={copyOf('firm.books.entry.rule')} value={origin.ruleName[lang]} />
      ) : null}
      {origin ? <NoteLines notes={origin.reasons} testID={`books-reasons-${entry.id}`} /> : null}
    </View>
  );
}

function EntryFacts({ entry }: Readonly<{ entry: JournalEntry }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { memberName } = useDirectory();
  const { data } = entry;
  const document = [data.document?.type, data.document?.number].filter(Boolean).join(' ');
  return (
    <View style={{ gap: space.xs }}>
      <StatusChip status={entry.status} />
      <Fact label={copyOf('firm.books.entry.date')} value={formatDate(data.entryDate, lang)} />
      {document ? <Fact label={copyOf('firm.books.entry.document')} value={document} /> : null}
      <Fact
        label={copyOf('firm.books.entry.total')}
        value={formatMoney(data.total, data.currency, lang)}
      />
      <Fact label={copyOf('firm.books.entry.createdBy')} value={memberName(data.createdBy)} />
      {data.postedBy && data.postedAt ? (
        <Fact
          label={copyOf('firm.books.entry.postedBy')}
          value={`${memberName(data.postedBy)}, ${formatDateTime(data.postedAt, lang)}`}
        />
      ) : null}
    </View>
  );
}

interface EntryPanelProps {
  books: Books;
  entry: JournalEntry;
  onEdit: (entry: JournalEntry) => void;
  /** Opens another entry: the one that took this back, or the one this took back. */
  onOpen: (id: string) => void;
  onClose: () => void;
}

/** What can be done with the entry; each write goes with the version on screen. */
function useEntryMoves({ books, entry, onOpen, onClose }: EntryPanelProps) {
  const api = useBooksApi();
  const calls = useBookCalls();
  const { run } = calls;
  const { changed } = books;
  const post = useCallback(async () => {
    if (!(await run(() => api.move('entries', entry, 'posted')))) return;
    changed();
    onClose();
  }, [run, api, entry, changed, onClose]);
  const drop = useCallback(async () => {
    if (!(await run(() => api.drop('entries', entry)))) return;
    changed();
    onClose();
  }, [run, api, entry, changed, onClose]);
  const takeBack = useCallback(
    async (reason: string, day: string | null) => {
      const done = await run(() => api.reverse(entry, reason, day));
      if (!done) return;
      changed();
      onOpen(done.value.id);
    },
    [run, api, entry, changed, onOpen],
  );
  return { calls, post, drop, takeBack };
}

function DraftActions({
  entry,
  moves,
  onEdit,
}: Readonly<{
  entry: JournalEntry;
  moves: ReturnType<typeof useEntryMoves>;
  onEdit: (entry: JournalEntry) => void;
}>) {
  const copyOf = useCopy();
  const { busy } = moves.calls;
  return (
    <>
      <PrimaryButton
        testID="books-entry-post-now"
        label={copyOf('firm.books.entry.post')}
        loading={busy}
        onPress={() => {
          fire(moves.post());
        }}
      />
      <SecondaryButton
        testID="books-entry-change"
        label={copyOf('firm.books.entry.change')}
        disabled={busy}
        onPress={() => {
          onEdit(entry);
        }}
      />
      {entry.data.source === 'bank' ? (
        <Text variant="caption">{copyOf('firm.books.problem.matched')}</Text>
      ) : (
        <DangerAction
          compact
          testID="books-entry-drop"
          label={copyOf('firm.books.entry.drop')}
          message={copyOf('firm.books.entry.drop.what')}
          busy={busy}
          disabled={busy}
          onConfirm={() => {
            fire(moves.drop());
          }}
        />
      )}
    </>
  );
}

function PostedActions({
  entry,
  moves,
  writable,
  onOpen,
}: Readonly<{
  entry: JournalEntry;
  moves: ReturnType<typeof useEntryMoves>;
  writable: boolean;
  onOpen: (id: string) => void;
}>) {
  const copyOf = useCopy();
  const { reversedBy, source } = entry.data;
  return (
    <>
      <Remark tone="info" testID="books-entry-final">
        <Text variant="label">{copyOf('firm.books.entry.final')}</Text>
      </Remark>
      {(['reversalOf', 'reversedBy'] as const).map((name) => {
        const id = entry.data[name];
        return id ? (
          <ChipButton
            key={name}
            testID={`books-entry-${name}`}
            label={copyOf(`firm.books.entry.${name}`)}
            onPress={() => {
              onOpen(id);
            }}
          />
        ) : null;
      })}
      {source === 'bank' && !reversedBy ? (
        <Text variant="caption">{copyOf('firm.books.problem.entry_settled')}</Text>
      ) : null}
      {writable && !reversedBy && source !== 'bank' ? (
        <DatedAction
          id="books-entry-reverse"
          text="firm.books.entry.reverse"
          optional
          busy={moves.calls.busy}
          onConfirm={(reason, day) => {
            fire(moves.takeBack(reason, day));
          }}
        />
      ) : null}
    </>
  );
}

/** One entry: its lines, where it comes from, and posting, changing or dropping a draft, or taking a posted one back. */
export function EntryPanel(props: Readonly<EntryPanelProps>) {
  const { books, entry, onEdit, onOpen, onClose } = props;
  const colors = useColors();
  const moves = useEntryMoves(props);
  const reload = useCallback(() => {
    books.changed();
    onClose();
  }, [books, onClose]);
  return (
    <View style={{ gap: space.md }} testID={`books-entry-${entry.id}`}>
      <Text color={colors.text}>{entry.data.description}</Text>
      <EntryFacts entry={entry} />
      <LinesTable entry={entry} chart={books.chart} />
      <OriginNotes entry={entry} />
      {entry.status.key === 'posted' ? (
        <PostedActions entry={entry} moves={moves} writable={books.writable} onOpen={onOpen} />
      ) : null}
      {entry.status.key === 'draft' && books.writable ? (
        <DraftActions entry={entry} moves={moves} onEdit={onEdit} />
      ) : null}
      <BookNoticeLine notice={moves.calls.notice} onReload={reload} testID="books-entry-notice" />
    </View>
  );
}
