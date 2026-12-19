import { type Href, useRouter } from 'expo-router';
import { type ReactNode, useEffect } from 'react';
import { useAuth } from '../../../providers';
import { useFlag } from '../../flags/useFlag';

/**
 * Help and Contact support exist for a signed-in person while the flag `support.help_center` is on; otherwise the
 * route goes back to the start. The flag only hides the screens: admin-service answers 404 while it is off.
 */
export function HelpGate({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  const router = useRouter();
  const on = useFlag('support.help_center');
  useEffect(() => {
    if (state.status === 'signedOut' || (state.status === 'signedIn' && !on))
      router.replace('/' as Href);
  }, [state.status, on, router]);
  return state.status === 'signedIn' && on ? <>{children}</> : null;
}
