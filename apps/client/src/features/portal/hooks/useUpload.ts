import { useCallback, useRef, useState } from 'react';
import { newIdempotencyKey } from '../../../api/retryPolicy';
import { usePlatform } from '../../../platform';
import type { PickedFile } from '../../../platform/types';
import { codeOf, isFinalCode } from '../../documents/model/uploadErrors';
import { fileProblem } from '../model/documents';
import { usePortal } from './PortalProvider';

type Setter<T> = (update: (prev: T) => T) => void;

function omit(from: Record<string, string>, key: string): Record<string, string> {
  return Object.fromEntries(Object.entries(from).filter(([k]) => k !== key));
}

/** Records how one item ended and why. */
function settle(
  setStates: Setter<Record<string, UploadState>>,
  setReasons: Setter<Record<string, string>>,
  itemId: string,
  state: UploadState,
  code: string,
): void {
  setStates((prev) => ({ ...prev, [itemId]: state }));
  setReasons((prev) => ({ ...prev, [itemId]: code }));
}

export type UploadState = 'uploading' | 'done' | 'failed' | 'refused';

/**
 * Uploads one file to a requested item: asks the BFF for the pre-signed address, then PUTs the bytes there and completes the upload (card or
 * tax data never passes through here, only the file). The idempotency key of an item stays until it succeeds, so
 * "try again" after a failure registers nothing twice. A failure keeps its error code in `reasons`, shown with the
 * same texts as the upload queue; a refusal no new try can mend (`isFinalCode`) is `refused` and drops the key, so the
 * next file is a fresh upload. When the device reports no connection nothing is sent (`failed`, code `network`).
 */
export function useUpload(onDone: () => void) {
  const { api, client } = usePortal();
  const { files } = usePlatform();
  const [states, setStates] = useState<Record<string, UploadState>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const keys = useRef<Record<string, string>>({});

  const run = useCallback(
    async (requestId: string, itemId: string, file: PickedFile) => {
      const problem = fileProblem(file);
      if (problem) return settle(setStates, setReasons, itemId, 'refused', problem);
      if (files.isOnline?.() === false) {
        return settle(setStates, setReasons, itemId, 'failed', 'network');
      }
      setStates((prev) => ({ ...prev, [itemId]: 'uploading' }));
      setReasons((prev) => omit(prev, itemId));
      keys.current[itemId] ??= newIdempotencyKey();
      try {
        const target = await api.uploadTarget(
          { requestId, itemId },
          { fileName: file.name, contentType: file.type, size: file.size },
          keys.current[itemId],
          client,
        );
        await api.putBytes(target, file.blob);
        if (target.fileId) await api.completeUpload({ requestId, itemId }, target.fileId, client);
        delete keys.current[itemId];
        setStates((prev) => ({ ...prev, [itemId]: 'done' }));
        onDone();
      } catch (e) {
        const code = codeOf(e);
        if (isFinalCode(code)) delete keys.current[itemId];
        settle(setStates, setReasons, itemId, isFinalCode(code) ? 'refused' : 'failed', code);
      }
    },
    [api, client, onDone, files],
  );
  return { states, reasons, run };
}
