import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useCallback, useState } from 'react';
import { useAuth } from '../../../providers';
import { switchBack } from '../../accountantWorkspace';
import { WORKSPACE_ROUTE } from '../../accountantWorkspace';
import { attempt } from '../../../api/attempt';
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
  const custody = acting?.kind === 'custody';

  // A grant ends its own acting context; a custodian ends whatever the session acts under and returns to the workspace.
  const leave = useCallback(async () => {
    if (!custody && !grantId) return;
    setBusy(true);
    setFailed(false);
    const result = await attempt(() =>
      custody ? switchBack(api) : api.closeClient(grantId as string),
    );
    if (result.ok) {
      await reload();
      router.replace(toHref(custody ? WORKSPACE_ROUTE : AFTER_LEAVE));
    } else setFailed(true);
    setBusy(false);
  }, [api, custody, grantId, reload, router]);

  if (!acting) return null;
  return (
    <ActingBannerView acting={acting} busy={busy} failed={failed} onLeave={() => void leave()} />
  );
}
