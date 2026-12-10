import { type Href, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useAuth } from '../../../providers';
import { attempt } from '../api/attempt';
import { ActingBannerView } from './ActingBannerView';

/** Where an accountant goes after leaving a client. */
export const AFTER_LEAVE = '/accountant/clients';

/**
 * Mounted once in the root layout, above every screen: shows while `me.acting` is set. Leaving ends the acting
 * session at the BFF, refreshes `me` (the banner goes away) and opens the client list.
 */
export function ActingBanner() {
  const { state, api, reload } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const acting = state.status === 'signedIn' ? (state.me.acting ?? null) : null;
  const grantId = acting?.grantId;

  const leave = useCallback(async () => {
    if (!grantId) return;
    setBusy(true);
    setFailed(false);
    const result = await attempt(() => api.closeClient(grantId));
    if (result.ok) {
      await reload();
      router.replace(AFTER_LEAVE as Href);
    } else setFailed(true);
    setBusy(false);
  }, [api, grantId, reload, router]);

  if (!acting) return null;
  return (
    <ActingBannerView acting={acting} busy={busy} failed={failed} onLeave={() => void leave()} />
  );
}
