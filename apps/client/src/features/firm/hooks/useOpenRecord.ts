import { toHref } from '../../../platform';
import { useRouter } from 'expo-router';
import { createContext, useCallback, useContext } from 'react';
import { Platform } from 'react-native';
import { recordHref } from '../model/recordSheet';

/** True inside the wide workspace frame (AF45): a record then opens in the side sheet over its list. */
export const SheetFrameContext = createContext(false);

const currentPath = (): string =>
  Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.pathname : '/firm';

/**
 * What a list calls to open a record: in the wide frame the same list with `?record=<type>:<id>` (the sheet), else the
 * record's own full screen. The one place that decides, so no list knows about the sheet.
 */
export function useOpenRecord(): (type: string, id: string) => void {
  const router = useRouter();
  const framed = useContext(SheetFrameContext);
  return useCallback(
    (type, id) => router.push(toHref(recordHref(framed, currentPath(), type, id))),
    [router, framed],
  );
}
