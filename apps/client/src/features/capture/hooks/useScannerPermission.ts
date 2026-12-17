import { useCallback, useEffect, useState } from 'react';
import { usePlatform } from '../../../platform';
import type { ScannerPermission } from '../../../platform';

/** The camera permission: read on mount, asked for only from a tap (`request`). */
export function useScannerPermission() {
  const { scanner } = usePlatform();
  const [permission, setPermission] = useState<ScannerPermission | 'checking'>('checking');

  useEffect(() => {
    let current = true;
    void scanner.getPermission().then((p) => current && setPermission(p));
    return () => {
      current = false;
    };
  }, [scanner]);

  const request = useCallback(async () => {
    setPermission(await scanner.requestPermission());
  }, [scanner]);
  return { permission, request };
}
