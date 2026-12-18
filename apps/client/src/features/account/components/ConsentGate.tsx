import { type Href, usePathname, useRootNavigationState, useRouter } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { useFlag } from '../../flags/useFlag';
import { useAuth } from '../../../providers';
import {
  consentAcceptanceRequired,
  setConsentAcceptanceRequired,
  subscribeToConsentGate,
} from '../model/consentGate';

export const UPDATED_TERMS_PATH = '/updated-terms';

/**
 * After sign-in (flag `account.consent_gate`): asks identity whether a required document has a newer version the person
 * has not accepted, and keeps the person on the "updated terms" screen until they do. A failed or refused check (offline,
 * someone acting for the owner) lets the person through: the next sign-in asks again.
 */
export function ConsentGate() {
  const enabled = useFlag('account.consent_gate');
  const { state, api } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const ready = Boolean(useRootNavigationState()?.key);
  const required = useSyncExternalStore(
    subscribeToConsentGate,
    consentAcceptanceRequired,
    consentAcceptanceRequired,
  );
  const userId = state.status === 'signedIn' ? state.me.id : null;

  useEffect(() => {
    if (!enabled || !userId) {
      setConsentAcceptanceRequired(false);
      return;
    }
    let active = true;
    api
      .consents()
      .then((c) => {
        if (active) setConsentAcceptanceRequired(c.requiresAcceptance);
      })
      .catch(() => {
        if (active) setConsentAcceptanceRequired(false);
      });
    return () => {
      active = false;
    };
  }, [enabled, userId, api]);

  useEffect(() => {
    // the legal texts stay readable here: that is what the person is asked to accept
    if (required && ready && pathname !== UPDATED_TERMS_PATH && !pathname.startsWith('/legal/'))
      router.replace(UPDATED_TERMS_PATH as Href);
  }, [required, ready, pathname, router]);
  return null;
}
