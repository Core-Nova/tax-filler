import { type Dispatch, type SetStateAction, useCallback, useState } from 'react';
import { ApiError } from '../../../api/client';
import type { PickedFile } from '../../../platform/types';
import { useFlag } from '../../flags/useFlag';
import { type UploadPlace, takesStatements, withStatementType } from '../model/documents';
import { splitPicked } from '../model/documentStore';
import { useFirm } from './FirmProvider';
import { uploadFile } from './useFileUpload';

export type BulkLine = {
  name: string;
  state: 'waiting' | 'working' | 'done' | 'refused' | 'failed';
  reason?: string;
};

function setLine(
  setLines: Dispatch<SetStateAction<BulkLine[]>>,
  index: number,
  line: BulkLine,
): void {
  setLines((now) => now.map((l, i) => (i === index ? line : l)));
}

/**
 * Bulk upload (AF11): several files in one go, each its own record, one after the other. A file the store would
 * refuse (type, size) never leaves the device; one that fails does not stop the rest. After the last the lists read
 * again.
 */
export function useBulkUpload(onDone: () => void) {
  const { api } = useFirm();
  const importOn = useFlag('firm.bank_import');
  const [lines, setLines] = useState<BulkLine[]>([]);
  const [running, setRunning] = useState(false);

  const run = useCallback(
    async (place: UploadPlace, picked: PickedFile[]) => {
      const statements = takesStatements(place.kind, importOn);
      const files = statements ? picked.map(withStatementType) : picked;
      const verdicts = files.map((f) => ({
        file: f,
        reason: splitPicked([f], statements).refused[0]?.reason,
      }));
      setLines(
        verdicts.map(({ file, reason }): BulkLine =>
          reason
            ? { name: file.name, state: 'refused', reason }
            : { name: file.name, state: 'waiting' },
        ),
      );
      setRunning(true);
      let done = 0;
      for (const [at, { file, reason }] of verdicts.entries()) {
        if (reason) continue;
        setLine(setLines, at, { name: file.name, state: 'working' });
        try {
          await uploadFile(api, place, file);
          setLine(setLines, at, { name: file.name, state: 'done' });
          done += 1;
        } catch (e) {
          const code = e instanceof ApiError ? e.code : 'generic';
          setLine(setLines, at, { name: file.name, state: 'failed', reason: code });
        }
      }
      setRunning(false);
      if (done > 0) onDone();
    },
    [api, onDone, importOn],
  );
  return { lines, running, run };
}
