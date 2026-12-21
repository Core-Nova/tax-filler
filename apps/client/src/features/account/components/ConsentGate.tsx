import { usePathname, useRootNavigationState, useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useFlag } from '../../flags/useFlag';
import { useAuth } from '../../../providers';
import {
  consentAcceptanceRequired,
  gateExempt,
  setConsentAcceptanceRequired,
  subscribeToConsentGate,
} from '../model/consentGate';

export const UPDATED_TERMS_PATH = '/updated-terms';

/**
 * After sign-in (flag `account.consent_gate`): asks identity whether a required document has a newer version the person
 * has not accepted, and keeps the person on the "updated terms" screen until they do. A failed or refused check (offline,
 * someone acting for the owner) lets the person through: the next sign-in asks again. V07: it asks again whenever the app
 * comes back to the foreground (a version that applies from today reaches someone who stays signed in), and lets the
 * person read the legal texts and use the account pages (export, deletion) without accepting.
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
  const [checks, setChecks] = useState(0);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') setChecks((n) => n + 1);
    });
    return () => sub.remove();
  }, []);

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
  }, [enabled, userId, api, checks]);

  useEffect(() => {
    // the legal texts and account pages stay reachable: see gateExempt
    if (required && ready && !gateExempt(pathname)) router.replace(toHref(UPDATED_TERMS_PATH));
  }, [required, ready, pathname, router]);
  return null;
}
