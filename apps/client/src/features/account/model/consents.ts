import type { ConsentPurpose, Consents } from '@taxfiller/api-types';
import type { MessageKey } from '../../../i18n/messages';

export type { ConsentPurpose, Consents };

/** Names of the purposes the legal documents define (docs/legal); another purpose shows its own key. */
const PURPOSE_NAMES: Record<string, MessageKey> = {
  terms: 'consents.purpose.terms',
  privacy: 'consents.purpose.privacy',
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
