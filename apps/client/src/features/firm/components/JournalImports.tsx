import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import type { JournalImport, JournalLine } from '../model/journal';
import { Caption } from './FileParts';
import { ChipButton } from './FirmParts';

interface Paged<T> {
  items: T[];
  next: string | null;
  failed: boolean;
  loaded: boolean;
}

/** Pages read with a cursor, appended in order; a new `key` starts again. */
function usePaged<T>(
  read: (cursor?: string) => Promise<{ items: T[]; nextCursor: string | null }>,
  key: string,
) {
  const [state, setState] = useState<Paged<T>>({
    items: [],
    next: null,
    failed: false,
    loaded: false,
  });
  const readRef = useRef(read);
  readRef.current = read;
  const load = useCallback((cursor?: string) => {
    readRef
      .current(cursor)
      .then((page) => {
        setState((s) => ({
          items: cursor ? [...s.items, ...page.items] : page.items,
          next: page.nextCursor,
          failed: false,
          loaded: true,
        }));
      })
      .catch(() => {
        setState((s) => ({ ...s, failed: true }));
      });
  }, []);
  useEffect(() => {
    setState({ items: [], next: null, failed: false, loaded: false });
    load();
  }, [load, key]);
  return {
    ...state,
    more: () => {
      if (state.next) load(state.next);
    },
  };
}

/** The earlier imports of the client, newest first, with status and date; one is opened to read it. */
export function JournalList({
  clientId,
  entityId,
  refreshKey,
  onOpen,
}: Readonly<{
  clientId: string;
  entityId: string | undefined;
  refreshKey: number;
  onOpen: (item: JournalImport) => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { api } = useFirm();
  const list = usePaged(
    (cursor) => api.journalImports(clientId, entityId, cursor),
    `${clientId}:${entityId ?? ''}:${String(refreshKey)}`,
  );
  return (
    <View style={{ gap: space.sm }} testID="journal-list">
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.journal.list')}
      </Text>
      {list.loaded && list.items.length === 0 ? (
        <Text color={colors.textSecondary} testID="journal-list-none">
          {copyOf('firm.journal.list.none')}
        </Text>
      ) : null}
      {list.failed ? (
        <Text accessibilityRole="alert" color={colors.error}>
          {copyOf('firm.guard.failed')}
        </Text>
      ) : null}
      <View accessibilityRole="list" style={{ gap: space.xs }}>
        {list.items.map((item) => {
          const date = formatDate(item.createdAt, lang);
          return (
            <View
              key={item.id}
              accessibilityRole="listitem"
              testID={`journal-item-${item.id}`}
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: space.sm,
                alignItems: 'center',
              }}
            >
              <Text>
                {copyOf('firm.journal.list.item', { date, lines: String(item.lineCount) })}
              </Text>
              <Caption text={copyOf(`firm.journal.status.${item.status}`)} />
              <ChipButton
                testID={`journal-open-${item.id}`}
                label={copyOf('firm.journal.list.open', { date })}
                onPress={() => {
                  onOpen(item);
                }}
              />
            </View>
          );
        })}
      </View>
      {list.next ? (
        <ChipButton
          testID="journal-list-more"
          label={copyOf('firm.journal.list.more')}
          onPress={list.more}
        />
      ) : null}
    </View>
  );
}

function lineText(copyOf: ReturnType<typeof useCopy>, line: JournalLine, date: string): string {
  const base = copyOf('firm.journal.lines.line', {
    row: String(line.row),
    date,
    document: line.documentNumber,
    debit: line.debitAccount,
    credit: line.creditAccount,
    amount: line.amount,
    currency: line.currency,
  });
  if (!line.debitTarget || !line.creditTarget) return base;
  return `${base}; ${copyOf('firm.journal.lines.mapped', { debit: line.debitTarget, credit: line.creditTarget })}`;
}

/** The lines of one import in file order, a page at a time; amounts are shown as the decimal strings they are. */
export function JournalLines({ importId }: Readonly<{ importId: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { api } = useFirm();
  const lines = usePaged((cursor) => api.journalLines(importId, cursor), importId);
  return (
    <View style={{ gap: space.sm }} testID="journal-lines">
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.journal.lines')}
      </Text>
      {lines.loaded && lines.items.length === 0 ? (
        <Text color={colors.textSecondary}>{copyOf('firm.journal.lines.empty')}</Text>
      ) : null}
      {lines.failed ? (
        <Text accessibilityRole="alert" color={colors.error}>
          {copyOf('firm.guard.failed')}
        </Text>
      ) : null}
      <View accessibilityRole="list" style={{ gap: space.xs }}>
        {lines.items.map((line) => (
          <View key={line.line} accessibilityRole="listitem">
            <Text testID={`journal-line-${String(line.line)}`}>
              {lineText(copyOf, line, formatDate(line.entryDate, lang))}
            </Text>
          </View>
        ))}
      </View>
      {lines.next ? (
        <ChipButton
          testID="journal-lines-more"
          label={copyOf('firm.journal.lines.more')}
          onPress={lines.more}
        />
      ) : null}
    </View>
  );
}
