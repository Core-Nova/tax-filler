import { useSegments } from 'expo-router';
import { useCallback } from 'react';
import { useAuth } from '../../../providers';
import { usePageViews } from '../hooks/usePageViews';

/** Mounted once in the root layout: counts each opened screen by its route template (OP03; web only). */
export function PageViewTracker() {
  const { api } = useAuth();
  const send = useCallback((route: string) => void api.pageView(route), [api]);
  usePageViews(useSegments(), send);
  return null;
}
