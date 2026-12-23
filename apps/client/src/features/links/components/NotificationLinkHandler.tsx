import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toHref, usePlatform } from '../../../platform';
import { resolveLink } from '../model/deepLink';

/**
 * Opens the link of the notification the person tapped: the one that started the app (a cold start) and each one
 * tapped while it runs. The link goes through the same parser as any other address, so a link this app does not know
 * is ignored. A link is held (in memory, it carries ids only) until the navigator exists and the person is signed in:
 * a tap that started the app while the session was still being renewed, or after it ended, opens its screen once the
 * person is in, instead of being lost to the sign-in redirect. Renders nothing.
 */
export function NotificationLinkHandler({
  ready,
  signedIn = true,
}: Readonly<{ ready: boolean; signedIn?: boolean }>) {
  const { push } = usePlatform();
  const router = useRouter();
  const pending = useRef<string | null>(null);
  const [arrived, setArrived] = useState(0);

  const hold = useCallback((link: string | null) => {
    const route = link ? resolveLink(link) : null;
    if (!route) return;
    pending.current = route;
    setArrived((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!push.available) return undefined;
    let active = true;
    let tapped = false;
    void push.initialLink().then((link) => {
      // a tap that came in meanwhile is newer than the one that started the app
      if (active && !tapped) hold(link);
    });
    const stop = push.onOpen((link) => {
      tapped = true;
      hold(link);
    });
    return () => {
      active = false;
      stop();
    };
  }, [push, hold]);

  useEffect(() => {
    const route = pending.current;
    if (!ready || !signedIn || !route) return;
    pending.current = null;
    router.push(toHref(route));
  }, [ready, signedIn, arrived, router]);

  return null;
}
