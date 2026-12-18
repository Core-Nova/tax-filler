/**
 * Cookie consent (V09): the purposes, the stored record and the one question non-essential code must ask.
 * Pure functions; the state the screens share is in `consentStore.ts`, the storage in `../api/consentStorage.ts`.
 * Strictly necessary storage (the session cookie, the consent record itself) needs no consent and is not a purpose here.
 */

/**
 * The purposes a person can switch on or off. One list: the settings panel is built from it and `isAllowed` accepts
 * nothing else. The cookie notice (docs/legal/cookie-notice) names none today, because the app sets no analytics
 * cookie; `analytics` is listed so that the choice exists before the first analytics code does.
 */
export const CONSENT_PURPOSES = ['analytics'] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

/**
 * The version of the cookie policy the decision was made under. Raise it when the notice changes what is stored or
 * which purposes exist: a record with another version counts as no decision and the banner asks again.
 */
export const CONSENT_POLICY_VERSION = 1;

/** Where the record lives in browser storage (first-party, never sent anywhere). */
export const CONSENT_STORAGE_KEY = 'tf_cookie_consent';

/** What is stored: no identifier and no personal data, only the version, the time and the choice per purpose. */
export interface ConsentRecord {
  version: number;
  /** ISO 8601 time of the decision, from the injected clock. */
  decidedAt: string;
  purposes: Record<ConsentPurpose, boolean>;
}

/** A source of the current time; injected so that tests use a fixed one. */
export type Clock = () => Date;
export const systemClock: Clock = () => new Date();

/** Every purpose set to one value. */
export function allPurposes(value: boolean): Record<ConsentPurpose, boolean> {
  return Object.fromEntries(CONSENT_PURPOSES.map((p) => [p, value])) as Record<
    ConsentPurpose,
    boolean
  >;
}

export function buildRecord(
  purposes: Record<ConsentPurpose, boolean>,
  clock: Clock,
  version: number = CONSENT_POLICY_VERSION,
): ConsentRecord {
  return { version, decidedAt: clock().toISOString(), purposes: { ...purposes } };
}

/** Reads a stored value; anything that is not a well-formed record is no decision. Unknown purposes are dropped. */
export function parseConsent(raw: string | null | undefined): ConsentRecord | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const { version, decidedAt, purposes } = value as Record<string, unknown>;
    if (typeof version !== 'number' || !Number.isInteger(version)) return null;
    if (typeof decidedAt !== 'string' || Number.isNaN(Date.parse(decidedAt))) return null;
    if (typeof purposes !== 'object' || purposes === null) return null;
    const given = purposes as Record<string, unknown>;
    // a missing purpose counts as "no": consent is never assumed
    const clean = Object.fromEntries(CONSENT_PURPOSES.map((p) => [p, given[p] === true])) as Record<
      ConsentPurpose,
      boolean
    >;
    return { version, decidedAt, purposes: clean };
  } catch {
    return null;
  }
}

/** The record counts today: it was made under the current policy version. */
export function isCurrent(record: ConsentRecord | null): record is ConsentRecord {
  return record !== null && record.version === CONSENT_POLICY_VERSION;
}

/** Pure form of the answer: true only for a current record that grants the purpose. */
export function allows(record: ConsentRecord | null, purpose: ConsentPurpose): boolean {
  return isCurrent(record) && record.purposes[purpose] === true;
}

/** Purposes that exist on a target: browsers have cookies and storage; phones have neither, so no purpose applies. */
export function applicablePurposes(isWeb: boolean): readonly ConsentPurpose[] {
  return isWeb ? CONSENT_PURPOSES : [];
}
