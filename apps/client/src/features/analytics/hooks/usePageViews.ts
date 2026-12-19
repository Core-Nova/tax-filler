import { useEffect, useRef } from 'react';
import { useConsentAllows } from '../../cookieConsent';
import { useFlag } from '../../flags/useFlag';
import { type BrowserSignals, refusesTracking, routeTemplate } from '../model/pageView';

/** Sends one page view; must never throw and never wait (the app passes `Api.pageView`). */
export type SendPageView = (route: string) => void;

const browserSignals = (): BrowserSignals | undefined =>
  typeof navigator === 'undefined' ? undefined : navigator;

/**
 * OP03, web: one page view per screen the person opens, by its route template only. Sends only while the flag
 * `ops.product_analytics` is on, the cookie choice allows `analytics`, and the browser says neither Do Not Track nor
 * Global Privacy Control. The same template twice in a row is sent once; coming back after another screen counts
 * again. Nothing is stored (no storage, no cookie, no id); the phone build uses `usePageViews.native.ts` (nothing).
 */
export function usePageViews(
  segments: readonly string[],
  send: SendPageView,
  signals: BrowserSignals | undefined = browserSignals(),
): void {
  const flag = useFlag('ops.product_analytics');
  const consent = useConsentAllows('analytics');
  const enabled = flag && consent && !refusesTracking(signals);
  const template = routeTemplate(segments);
  // the template on screen once it was sent; another screen clears it, so a revisit counts again
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (template !== sent.current) sent.current = null;
    if (!enabled || template === null || template === sent.current) return;
    sent.current = template;
    send(template);
  }, [enabled, template, send]);
}
