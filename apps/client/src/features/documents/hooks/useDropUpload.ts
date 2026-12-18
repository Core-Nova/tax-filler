import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { Api } from '../../../api/client';
import type { PickedFile } from '../../../documents/io';
import { shrinkAllForUpload } from '../../../documents/downscale';
import { usePlatform } from '../../../platform';
import { overallPercent } from '../model/dropQueue';
import type { AddTarget } from '../model/uploadQueue';
import { getUploadQueue } from './uploadQueueInstance';

/**
 * The drop area's uploads, taken from the app's upload queue: files go on when the person leaves
 * the screen, each row shows its own state and progress, and `onUploaded` runs once when the
 * queue has gone quiet after at least one file went through, so the documents list shows what
 * the service now reads.
 *
 * `scope` tells which rows this screen part shows: the drop area's own files ('drop', default) or
 * the files given to the document tiles ('tile'); both travel through the same queue.
 */
export function useDropUpload(args: {
  api: Api;
  caseId: () => string | undefined;
  onUploaded: () => void;
  scope?: 'drop' | 'tile';
}) {
  const { api, caseId, onUploaded, scope = 'drop' } = args;
  const { files: fileTools } = usePlatform();
  const queue = getUploadQueue();
  const all = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  const items = useMemo(
    () => all.filter((i) => (i.slot !== undefined) === (scope === 'tile')),
    [all, scope],
  );
  const online = useCallback(() => fileTools.isOnline?.() ?? true, [fileTools]);
  const latest = useRef(onUploaded);
  latest.current = onUploaded;

  useEffect(() => {
    queue.attach(api, online);
    return queue.onIdle(() => latest.current());
  }, [queue, api, online]);

  const add = useCallback(
    async (files: PickedFile[], target?: AddTarget) => {
      queue.attach(api, online);
      await queue.add(await shrinkAllForUpload(files, fileTools), caseId(), target);
    },
    [queue, api, caseId, fileTools, online],
  );
  const clear = useCallback(() => queue.clear(), [queue]);
  const retry = useCallback((id: number) => queue.retry(id), [queue]);
  const cancel = useCallback((id: number) => queue.cancel(id), [queue]);
  return { items, add, clear, retry, cancel, overall: overallPercent(items) };
}
