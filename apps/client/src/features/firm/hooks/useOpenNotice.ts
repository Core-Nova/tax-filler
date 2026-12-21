import type { Href } from 'expo-router';
import { useRouter } from 'expo-router';
import { useCallback, useContext } from 'react';
import { Platform } from 'react-native';
import { SheetFrameContext } from './useOpenRecord';
import { type NotificationInboxItem, noticeTarget, targetHref } from '../model/updates';

const currentPath = (): string =>
  Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.pathname : '/firm';

/**
 * What a list of notices calls to open the record one is about (AF45): the record's sheet over the list in the wide
 * frame, its own screen elsewhere. Returns false (and does nothing) for a notice that leads nowhere.
 */
export function useOpenNotice(): (notice: NotificationInboxItem) => boolean {
  const router = useRouter();
  const framed = useContext(SheetFrameContext);
  return useCallback(
    (notice) => {
      const target = noticeTarget(notice);
      if (!target) return false;
      router.push(targetHref(target, framed, currentPath()) as Href);
      return true;
    },
    [router, framed],
  );
}
