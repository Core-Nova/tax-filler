import { useCallback, useRef, useState } from 'react';
import { newIdempotencyKey } from '../../../api/retryPolicy';
import type { PickedFile } from '../../../platform/types';
import { fileProblem } from '../model/documents';
import { usePortal } from './PortalProvider';

export type UploadState = 'uploading' | 'done' | 'failed' | 'refused';

/**
 * Uploads one file to a requested item: asks the BFF for the pre-signed address, then PUTs the bytes there and completes the upload (card or
 * tax data never passes through here, only the file). The idempotency key of an item stays until it succeeds, so
 * "try again" after a failure registers nothing twice.
 */
export function useUpload(onDone: () => void) {
  const { api, client } = usePortal();
  const [states, setStates] = useState<Record<string, UploadState>>({});
  const keys = useRef<Record<string, string>>({});

  const run = useCallback(
    async (requestId: string, itemId: string, file: PickedFile) => {
      if (fileProblem(file)) return setStates((prev) => ({ ...prev, [itemId]: 'refused' }));
      setStates((prev) => ({ ...prev, [itemId]: 'uploading' }));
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
      } catch {
        setStates((prev) => ({ ...prev, [itemId]: 'failed' }));
      }
    },
    [api, client, onDone],
  );
  return { states, run };
}
