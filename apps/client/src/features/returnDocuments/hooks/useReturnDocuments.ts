import { useCallback, useEffect, useRef, useState } from 'react';
import { useLoad } from '../../../api/query/useLoad';
import { useReturnDocumentsApi } from '../api/returnDocumentsApi';
import { usePortal } from '../../portal';
import type { ReturnRequest } from '../model/returnDocuments';

const codeOf = (e: unknown) =>
  e instanceof Error && 'code' in e ? String((e as { code: unknown }).code) : 'generic';

/**
 * The return's document list of the chosen client group, and a runner for her moves on one line: it keeps which line is
 * busy and the error code of the last refused move per line, and reads the list again afterwards (also after a
 * refusal such as a changed version, so the screen shows what is true now). `tick` changes after an upload.
 */
export function useReturnDocuments(tick: number) {
  const api = useReturnDocumentsApi();
  const { client } = usePortal();
  const { state, reload } = useLoad(() => api.list(client), client ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const first = useRef(tick);

  useEffect(() => {
    if (tick !== first.current) {
      first.current = tick;
      reload();
    }
  }, [tick, reload]);

  const run = useCallback(
    async (lineId: string, move: () => Promise<unknown>): Promise<boolean> => {
      setBusy(lineId);
      setErrors((prev) => ({ ...prev, [lineId]: '' }));
      try {
        await move();
        reload();
        return true;
      } catch (e) {
        setErrors((prev) => ({ ...prev, [lineId]: codeOf(e) }));
        if (codeOf(e) === 'record_changed' || codeOf(e) === 'transition_not_allowed') reload();
        return false;
      } finally {
        setBusy(null);
      }
    },
    [reload],
  );

  const items: ReturnRequest[] | undefined =
    state.status === 'ready' ? state.data.items : undefined;
  return { api, state, items, busy, errors, run, reload };
}
