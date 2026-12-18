import { useCallback, useState } from 'react';
import { ApiError } from '../../../api/client';
import type { PickedFile } from '../../../platform/types';
import {
  type UploadPlace,
  createFileBody,
  uploadProblem,
  uploadTargetOf,
} from '../model/documents';
import { useFirm } from './FirmProvider';

/** The steps of one file: register, send the bytes, complete. Throws what the calls throw. */
export async function uploadFile(
  api: ReturnType<typeof useFirm>['api'],
  place: UploadPlace,
  file: PickedFile,
): Promise<void> {
  const created = await api.create('files', createFileBody(place, file));
  const target = uploadTargetOf(created);
  if (!target) throw new Error('no_upload_target');
  await api.putFileBytes(target, file.blob);
  await api.completeFile(created.id);
}

export type UploadState =
  | { kind: 'idle' }
  | { kind: 'working'; name: string }
  | { kind: 'done'; name: string }
  | { kind: 'refused'; reason: 'type' | 'size' }
  | { kind: 'failed'; code: string };

/**
 * Registers a firm file, sends the bytes to its pre-signed address and completes it: one file at a time, each step
 * once. A file the store would refuse (type, size) never leaves the device. After `done` the lists read again.
 */
export function useFileUpload(onDone: () => void) {
  const { api } = useFirm();
  const [state, setState] = useState<UploadState>({ kind: 'idle' });

  const run = useCallback(
    async (place: UploadPlace, file: PickedFile) => {
      const reason = uploadProblem(file);
      if (reason) {
        setState({ kind: 'refused', reason });
        return;
      }
      setState({ kind: 'working', name: file.name });
      try {
        await uploadFile(api, place, file);
        setState({ kind: 'done', name: file.name });
        onDone();
      } catch (e) {
        setState({ kind: 'failed', code: e instanceof ApiError ? e.code : 'generic' });
      }
    },
    [api, onDone],
  );
  return { state, run };
}
