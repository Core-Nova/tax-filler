import { type ComponentRef, useEffect, useRef } from 'react';
import type { ScrollView } from 'react-native';
import { space } from '../../../theme/tokens';

/** Where the tile named by `?focus=` sits, filled in by the layout of the groups. */
export interface FocusSpots {
  group: Record<string, number>;
  tile: number;
  groupKey: string;
  done: boolean;
}

/** Scrolls the documents page once to the tile named by `?focus=`, when the page is ready. */
export function useScrollToFocus(focus: string | undefined, ready: boolean) {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const spots = useRef<FocusSpots>({ group: {}, tile: 0, groupKey: '', done: false });
  useEffect(() => {
    if (!focus || !ready || spots.current.done) return;
    const timer = setTimeout(() => {
      const { group, tile, groupKey } = spots.current;
      if (!groupKey) return;
      spots.current.done = true;
      scrollRef.current?.scrollTo({
        y: Math.max(0, (group[groupKey] ?? 0) + tile - space.lg),
        animated: false,
      });
    }, 50);
    return () => clearTimeout(timer);
  }, [focus, ready]);
  return { scrollRef, spots };
}
