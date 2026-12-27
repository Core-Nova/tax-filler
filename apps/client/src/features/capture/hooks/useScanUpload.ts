import { useCallback, useState } from 'react';
import { useAuth } from '../../../providers';
import { usePlatform } from '../../../platform';
import { getUploadQueue } from '../../documents';
import type { ScanPage } from '../model/pages';
import { ScanError, buildScan } from '../model/scan';

export type ScanSubmit = { status: 'idle' | 'building'; error?: string };

/** The tile the scan was opened from: the document stays on it, whatever type is read (TX21). */
export interface ScanTarget {
  slot: string;
  /** The unreadable document the scan replaces. */
  replaceId?: string;
}

/**
 * Hands the pages to the app's upload queue: builds the one file (JPEG or PDF), writes it to the
 * cache and adds it to the queue, which uploads it in the background and repeats on a bad connection.
 */
export function useScanUpload(
  caseId: string | undefined,
  onFinished: () => void,
  target: ScanTarget | undefined,
) {
  const { scanner } = usePlatform();
  const { api } = useAuth();
  const [submit, setSubmit] = useState<ScanSubmit>({ status: 'idle' });

  const send = useCallback(
    async (pages: readonly ScanPage[]) => {
      setSubmit({ status: 'building' });
      try {
        const built = await buildScan(pages, scanner, Date.now().toString(36));
        const file = await scanner.storeFile(built.bytes, built.name, built.type);
        const queue = getUploadQueue();
        queue.attach(api);
        await queue.add([file], caseId, target);
        onFinished();
      } catch (e) {
        setSubmit({ status: 'idle', error: e instanceof ScanError ? e.code : 'scan_failed' });
      }
    },
    [scanner, api, caseId, onFinished, target],
  );
  return { submit, send };
}
