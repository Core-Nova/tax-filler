import type { ConsentPurpose, Consents } from '@taxfiller/api-types';
import type { Language, MessageKey } from '../../../i18n/messages';

export type { ConsentPurpose, Consents };

/** The key of the general terms (docs/legal/versions.yaml). */
export const TERMS = 'terms';

/** Names of the purposes the legal documents define (docs/legal); another purpose shows its own key. */
const PURPOSE_NAMES: Record<string, MessageKey> = {
  terms: 'consents.purpose.terms',
  privacy: 'consents.purpose.privacy',
  health_data: 'consents.purpose.health_data',
};

const STATUS_NAMES: Record<ConsentPurpose['status'], MessageKey> = {
  given: 'consents.status.given',
  withdrawn: 'consents.status.withdrawn',
  none: 'consents.status.none',
};

/** The message key of a purpose's name, or null when the app has no name for it. */
export function purposeName(purpose: string): MessageKey | null {
  return PURPOSE_NAMES[purpose] ?? null;
}

export function statusName(status: ConsentPurpose['status']): MessageKey {
  return STATUS_NAMES[status];
}

/** The purposes the person must accept again before going on (newer version, or never accepted). */
export function pendingAcceptance(consents: Consents): ConsentPurpose[] {
  return consents.purposes.filter((p) => p.requiresAcceptance);
}

/** Withdrawal is offered only where identity allows it and there is a consent to withdraw. */
export function canWithdraw(purpose: ConsentPurpose): boolean {
  return purpose.withdrawable && purpose.status === 'given';
}

/** An optional purpose that was never given or was withdrawn can be given from the account screen. */
export function canGive(purpose: ConsentPurpose): boolean {
  return !purpose.required && purpose.status !== 'given';
}

/** The version as shown to people: an unpublished text ("draft") has a translated name, dated versions show as they are. */
export function versionLabel(version: string, t: (key: 'consents.draftVersion') => string): string {
  return version === 'draft' ? t('consents.draftVersion') : version;
}

/** V07: "what changed" in the person's language, else in any language identity has, else null (no text written). */
export function changesText(purpose: ConsentPurpose, lang: Language): string | null {
  const changes = purpose.changes ?? {};
  return changes[lang] ?? Object.values(changes)[0] ?? null;
}

/**
 * Whether a changed version of the terms waits for someone who accepted an earlier one: only then is there an old
 * contract to stay on (ЗЗП чл. 147б, ал. 2).
 */
export function mayKeepOldTerms(pending: ConsentPurpose[]): boolean {
  return pending.some((p) => p.document === TERMS && p.status === 'given');
}

/** V07: the app page with the full text of a legal document (`/legal/terms`), or null for a purpose without one. */
export function legalPath(purpose: ConsentPurpose): string | null {
  return purpose.document ? `/legal/${purpose.document}` : null;
}

/** V07: "1 March 2027" in the person's language, for the day a version applies; the raw text when it is not a date. */
export function effectiveLabel(date: string, lang: Language): string {
  const parsed = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat(lang === 'bg' ? 'bg-BG' : 'en-GB', {
    dateStyle: 'long',
    timeZone: 'Europe/Sofia',
  }).format(parsed);
}
