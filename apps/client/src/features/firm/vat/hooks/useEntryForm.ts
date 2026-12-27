import { useCallback, useRef, useState } from 'react';
import { newIdempotencyKey } from '../../../../api/retryPolicy';
import { useI18n } from '../../../../providers';
import {
  type DraftProblems,
  type EntryDraft,
  draftBody,
  draftOf,
  draftPatch,
  draftProblems,
  emptyDraft,
} from '../model/entryDraft';
import type { Ledger, VatEntry, VatLayout } from '../model/types';
import { useAccountingApi } from './useAccountingApi';
import { useVatCalls } from './useVatCalls';

interface FormOf {
  periodId: string;
  ledger: Ledger;
  layout: VatLayout;
  /** The entry being changed; null for a new one. */
  entry: VatEntry | null;
  /** Called with the entry as it is stored now, or null after it was deleted. */
  onDone: (entry: VatEntry | null) => void;
}

/** The form of one entry: its draft, what is wrong with it, and the calls that save, move and delete it. */
export function useEntryForm({ periodId, ledger, layout, entry, onDone }: FormOf) {
  const api = useAccountingApi();
  const { lang } = useI18n();
  const calls = useVatCalls();
  const { run } = calls;
  const [draft, setDraft] = useState<EntryDraft>(() =>
    entry ? draftOf(entry, lang) : emptyDraft(),
  );
  const [problems, setProblems] = useState<DraftProblems>({});
  const key = useRef(newIdempotencyKey());

  const set = useCallback((patch: Partial<EntryDraft>) => {
    key.current = newIdempotencyKey();
    setDraft((now) => ({ ...now, ...patch }));
  }, []);

  const save = useCallback(
    async (acceptDuplicate = false) => {
      const found = draftProblems(draft, layout, ledger);
      setProblems(found);
      if (Object.keys(found).length > 0) return;
      const twin = acceptDuplicate ? { acceptDuplicate } : {};
      const done = await run(() =>
        entry
          ? api.editEntry(entry.id, { ...draftPatch(draft, entry), ...twin }, entry.version)
          : api.createEntry({ ...draftBody(draft), periodId, ledger, ...twin }, key.current),
      );
      if (done) onDone(done.value);
    },
    [draft, layout, ledger, entry, periodId, api, run, onDone],
  );

  const move = useCallback(
    async (to: string) => {
      if (!entry) return;
      const done = await run(() => api.moveEntry(entry.id, to, entry.version));
      if (done) onDone(done.value);
    },
    [api, entry, run, onDone],
  );

  const keepTwin = useCallback(async () => {
    if (!entry) return;
    const done = await run(() => api.editEntry(entry.id, { acceptDuplicate: true }, entry.version));
    if (done) onDone(done.value);
  }, [api, entry, run, onDone]);

  const remove = useCallback(async () => {
    if (!entry) return;
    const done = await run(() => api.removeEntry(entry.id, entry.version));
    if (done) onDone(null);
  }, [api, entry, run, onDone]);

  return { draft, set, problems, save, move, keepTwin, remove, calls };
}

export type EntryFormState = ReturnType<typeof useEntryForm>;
