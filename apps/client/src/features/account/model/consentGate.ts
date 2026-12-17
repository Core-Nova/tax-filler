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
