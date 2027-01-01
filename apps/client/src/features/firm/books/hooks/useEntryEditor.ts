import { useCallback, useState } from 'react';
import { sofiaDay } from '../../../../i18n/dates';
import { useI18n } from '../../../../providers';
import {
  type EntryDraft,
  type EntryProblems,
  LINES_MIN,
  type LineDraft,
  draftOfEntry,
  emptyEntry,
  emptyLine,
  entryBody,
  entryProblems,
  hasProblem,
  nextKey,
} from '../model/entryDraft';
import type { JournalEntry } from '../model/types';
import type { Books } from '../model/workspace';
import { useBookCalls, useBooksApi } from './useBooks';
import { useStableKey } from './useStableKey';

/** Lines made by matching a bank movement change only by undoing the match. */
export const linesLocked = (entry: JournalEntry | null): boolean => entry?.data.source === 'bank';

/**
 * The form of one entry: a new one or a draft. Storing it does not post it; "post" stores first and then posts what was
 * stored, so a refused post leaves the draft and is tried again on the same record.
 */
export function useEntryEditor(books: Books, entry: JournalEntry | null, onDone: () => void) {
  const api = useBooksApi();
  const { lang } = useI18n();
  const calls = useBookCalls();
  const keyOf = useStableKey();
  const { run } = calls;
  const { entityId, chart, changed } = books;
  const [stored, setStored] = useState(entry);
  const [draft, setDraft] = useState<EntryDraft>(() =>
    entry ? draftOfEntry(entry, lang) : emptyEntry(sofiaDay(new Date())),
  );
  const [problems, setProblems] = useState<EntryProblems | null>(null);

  const set = useCallback((patch: Partial<EntryDraft>) => {
    setDraft((now) => ({ ...now, ...patch }));
  }, []);
  const setLine = useCallback((key: number, patch: Partial<LineDraft>) => {
    setDraft((now) => ({
      ...now,
      lines: now.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    }));
  }, []);
  const addLine = useCallback(() => {
    setDraft((now) => ({ ...now, lines: [...now.lines, emptyLine(nextKey(now.lines))] }));
  }, []);
  const removeLine = useCallback((key: number) => {
    setDraft((now) =>
      now.lines.length <= LINES_MIN
        ? now
        : { ...now, lines: now.lines.filter((line) => line.key !== key) },
    );
  }, []);

  const store = useCallback(async () => {
    const body = entryBody(draft, chart);
    if (!stored) return run(() => api.addEntry(entityId, body, keyOf(body)));
    const { lines, ...rest } = body;
    const patch = linesLocked(stored) ? rest : { ...rest, lines };
    return run(() => api.edit<JournalEntry>('entries', stored, patch));
  }, [draft, chart, stored, run, api, entityId, keyOf]);

  const submit = useCallback(
    async (post: boolean) => {
      const found = entryProblems(draft, chart);
      setProblems(found);
      if (hasProblem(found)) return;
      const saved = await store();
      if (!saved) return;
      setStored(saved.value);
      if (post && !(await run(() => api.move('entries', saved.value, 'posted')))) return;
      changed();
      onDone();
    },
    [draft, chart, store, run, api, changed, onDone],
  );
  return { draft, set, setLine, addLine, removeLine, problems, submit, calls, stored };
}

export type EntryEditor = ReturnType<typeof useEntryEditor>;
