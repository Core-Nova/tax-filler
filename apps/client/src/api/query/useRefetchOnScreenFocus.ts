import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';

/**
 * Asks again whenever the screen comes back into focus (a screen above it was closed). The first focus is skipped: the
 * query itself fetches on mount, so the screen does not ask twice.
 */
export function useRefetchOnScreenFocus(refetch: () => unknown, enabled: boolean): void {
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      if (enabled) void refetch();
    }, [refetch, enabled]),
  );
}
