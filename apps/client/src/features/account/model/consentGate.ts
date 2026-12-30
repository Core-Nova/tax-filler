/**
 * Whether the signed-in person must accept a newer version of a required document before going on (D15, flag
 * `account.consent_gate`). Shared by the gate in the root layout, which sets it after sign-in, and the "updated terms"
 * screen, which clears it once the person accepted.
 */
let required = false;
const listeners = new Set<() => void>();

export function consentAcceptanceRequired(): boolean {
  return required;
}

export function setConsentAcceptanceRequired(value: boolean): void {
  if (value === required) return;
  required = value;
  listeners.forEach((listener) => listener());
}

export function subscribeToConsentGate(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Pages the gate lets the person open without accepting first (V07): the screen itself, the legal texts it links to, and
 * the account pages, where they can download their data or delete the account instead of accepting, and the page to write to
 * us, for someone who stays on the terms in force before the change (ЗЗП чл. 147б, ал. 2 and 3).
 */
const EXEMPT_PREFIXES = ['/updated-terms', '/legal/', '/account', '/account-deleted', '/support'];

export function gateExempt(pathname: string): boolean {
  return EXEMPT_PREFIXES.some(
    (prefix) =>
      pathname === prefix || pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`),
  );
}
