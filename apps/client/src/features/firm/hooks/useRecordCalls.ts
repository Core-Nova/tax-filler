import type { RecordAction, RecordEnvelope, RecordType } from '@taxfiller/api-types';
import { useCallback, useRef, useState } from 'react';
import { useI18n } from '../../../providers';
import type { PanelProblem } from '../../records';
import { type ListParams, outcomeOf } from '../api/firmApi';
import { guardKey } from '../model/pipeline';
import { useFirm } from './FirmProvider';
import { type Load, useLoad } from '../../../api/query/useLoad';
import type { CallNotice } from '../model/callNotice';

export type { CallNotice };

/** One list of records of a type, read again when the language, the type or the filter `key` changes. */
export function useRecords(type: RecordType, params: ListParams, key = '') {
  const { api } = useFirm();
  const { lang } = useI18n();
  return useLoad(() => api.list(type, params), `${lang}:${type}:${key}`);
}

/** The items of a loaded list, or an empty list while it loads or failed. */
export function itemsOfLoad(load: Load<{ items: RecordEnvelope[] }>) {
  return load.status === 'ready' ? load.data.items : [];
}

/**
 * Runs the writes of a screen one at a time: the refused call becomes a notice (the guard line, or the one `keyOf`
 * gives), the accepted one calls `onDone` so the lists are read again. A call that cannot reach the server is the
 * generic notice; no write is repeated.
 */
export function useCalls(
  onDone: () => void,
  keyOf: (problem: PanelProblem) => CallNotice = guardKey,
) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<CallNotice>(null);
  const running = useRef(false);

  const run = useCallback(
    async (call: () => Promise<unknown>): Promise<boolean> => {
      if (running.current) return false;
      running.current = true;
      setBusy(true);
      setNotice(null);
      try {
        const outcome = await outcomeOf(call);
        if (outcome.ok) {
          onDone();
          return true;
        }
        setNotice(keyOf(outcome.problem));
        return false;
      } catch {
        setNotice({ key: 'firm.guard.failed', reload: false });
        return false;
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [onDone, keyOf],
  );
  return { run, busy, notice, clear: () => setNotice(null) };
}

/** The target status of a move: `to` when the server names one, else its key. */
export function moveBody(action: RecordAction, input?: Record<string, string>) {
  const to = action.to ?? action.key;
  return input && Object.keys(input).length > 0 ? { to, input } : { to };
}

/** The server's moves of a record that need no input (they run from a button on the row). */
export function plainMoves(record: RecordEnvelope): RecordAction[] {
  return record.actions.filter((a) => a.kind === 'transition' && (a.input ?? []).length === 0);
}

/** Creates, moves and removes records of one type through the API, each as one call of `useCalls`. */
export function useRecordWrites(type: RecordType, calls: ReturnType<typeof useCalls>) {
  const { api } = useFirm();
  return {
    create: (body: Record<string, unknown>) => calls.run(() => api.create(type, body)),
    move: (record: RecordEnvelope, action: RecordAction, input?: Record<string, string>) =>
      calls.run(() => api.transition(type, record.id, record.version, moveBody(action, input))),
    remove: (record: RecordEnvelope) =>
      calls.run(() => api.remove(type, record.id, record.version)),
    edit: (record: RecordEnvelope, patch: Record<string, unknown>) =>
      calls.run(() => api.edit(type, record.id, patch, record.version)),
  };
}
