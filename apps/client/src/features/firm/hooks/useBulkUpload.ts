import { useCallback, useState } from 'react';
import { ApiError } from '../../../api/client';
import type { PickedFile } from '../../../platform/types';
import type { UploadPlace } from '../model/documents';
import { splitPicked } from '../model/documentStore';
import { useFirm } from './FirmProvider';
import { uploadFile } from './useFileUpload';

export type BulkLine = {
  name: string;
  state: 'waiting' | 'working' | 'done' | 'refused' | 'failed';
  reason?: string;
};

/**
 * Bulk upload (AF11): several files in one go, each its own record, one after the other. A file the store would
 * refuse (type, size) never leaves the device; one that fails does not stop the rest. After the last the lists read
 * again.
 */
export function useBulkUpload(onDone: () => void) {
  const { api } = useFirm();
  const [lines, setLines] = useState<BulkLine[]>([]);
  const [running, setRunning] = useState(false);

  const run = useCallback(
    async (place: UploadPlace, files: PickedFile[]) => {
      const verdicts = files.map((f) => ({ file: f, reason: splitPicked([f]).refused[0]?.reason }));
      setLines(
        verdicts.map(({ file, reason }): BulkLine =>
          reason
            ? { name: file.name, state: 'refused', reason }
            : { name: file.name, state: 'waiting' },
        ),
      );
      setRunning(true);
      const set = (index: number, line: BulkLine) =>
        setLines((now) => now.map((l, i) => (i === index ? line : l)));
      let done = 0;
      for (const [at, { file, reason }] of verdicts.entries()) {
        if (reason) continue;
        set(at, { name: file.name, state: 'working' });
        try {
          await uploadFile(api, place, file);
          set(at, { name: file.name, state: 'done' });
          done += 1;
        } catch (e) {
          const code = e instanceof ApiError ? e.code : 'generic';
          set(at, { name: file.name, state: 'failed', reason: code });
        }
      }
      setRunning(false);
      if (done > 0) onDone();
    },
    [api, onDone],
  );
  return { lines, running, run };
}
