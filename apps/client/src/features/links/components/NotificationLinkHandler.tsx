import { type Href, useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useEffect } from 'react';
import { usePlatform } from '../../../platform';
import { resolveLink } from '../model/deepLink';

function openLink(router: { push: (href: Href) => void }, link: string): void {
  const route = resolveLink(link);
  if (route) router.push(toHref(route));
}

/**
 * Opens the link of the notification the person tapped: the one that started the app and each one
 * tapped while it runs. The link goes through the same parser as any other address, so a link this
 * app does not know is ignored. Renders nothing.
 */
export function NotificationLinkHandler({ ready }: { ready: boolean }) {
  const { push } = usePlatform();
  const router = useRouter();
  useEffect(() => {
    if (!ready || !push.available) return undefined;
    let active = true;
    void push.initialLink().then((link) => {
      if (active && link) openLink(router, link);
    });
    const stop = push.onOpen((link) => openLink(router, link));
    return () => {
      active = false;
      stop();
    };
  }, [push, router, ready]);
  return null;
}
