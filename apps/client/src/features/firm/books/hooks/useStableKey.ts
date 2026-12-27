import { useCallback, useRef } from 'react';
import { newIdempotencyKey } from '../../../../api/retryPolicy';

/**
 * An idempotency key per content: pressing the button again after an answer that never came sends the same key, so the
 * record is not made twice; changed content gets a new one.
 */
export function useStableKey(): (content: unknown) => string {
  const last = useRef({ text: '', key: '' });
  return useCallback((content) => {
    const text = JSON.stringify(content);
    if (last.current.text !== text) last.current = { text, key: newIdempotencyKey() };
    return last.current.key;
  }, []);
}
