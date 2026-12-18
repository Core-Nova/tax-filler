import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import type { Api } from '../../../api/client';
import type { PickedFile } from '../../../documents/io';
import { shrinkAllForUpload } from '../../../documents/downscale';
import { usePlatform } from '../../../platform';
import { overallPercent } from '../model/dropQueue';
import { getUploadQueue } from './uploadQueueInstance';

/**
 * The drop area's uploads, taken from the app's upload queue: files go on when the person leaves
 * the screen, each row shows its own state and progress, and `onUploaded` runs once when the
 * queue has gone quiet after at least one file went through, so the documents list shows what
 * the service now reads.
 */
export function useDropUpload(args: {
  api: Api;
  caseId: () => string | undefined;
  onUploaded: () => void;
}) {
  const { api, caseId, onUploaded } = args;
  const { files: fileTools } = usePlatform();
  const queue = getUploadQueue();
  const items = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  const latest = useRef(onUploaded);
  latest.current = onUploaded;

  useEffect(() => {
    queue.attach(api);
    return queue.onIdle(() => latest.current());
  }, [queue, api]);

  const add = useCallback(
    async (files: PickedFile[]) => {
      queue.attach(api);
      await queue.add(await shrinkAllForUpload(files, fileTools), caseId());
    },
    [queue, api, caseId, fileTools],
  );
  const clear = useCallback(() => queue.clear(), [queue]);
  const retry = useCallback((id: number) => queue.retry(id), [queue]);
  const cancel = useCallback((id: number) => queue.cancel(id), [queue]);
  return { items, add, clear, retry, cancel, overall: overallPercent(items) };
}
