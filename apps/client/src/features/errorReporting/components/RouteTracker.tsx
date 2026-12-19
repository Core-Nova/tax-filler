import { useSegments } from 'expo-router';
import { useEffect } from 'react';
import { setRouteTemplate, templateOf } from '../model/routeStore';

/** Keeps the route TEMPLATE of the screen in front for error reports (never the URL: it holds case and document ids). */
export function RouteTracker() {
  const template = templateOf(useSegments());
  useEffect(() => {
    setRouteTemplate(template);
  }, [template]);
  return null;
}
