import type { DataAccessEntry, DataAccessPage } from '@taxfiller/api-types';
import type { MessageKey } from '../../../i18n/messages';

export type { DataAccessEntry, DataAccessPage };

/** Who acted, as a message key and its value: "your accountant", "support", "service filing-service". */
export function whoOf(entry: DataAccessEntry): { key: MessageKey; name?: string } {
  const { relationship, bundle } = entry.actor;
  if (relationship === 'delegate') return { key: 'account.access.who.delegate' };
  if (relationship === 'staff') {
    return {
      key: bundle === 'SUPPORT' ? 'account.access.who.support' : 'account.access.who.staff',
    };
  }
  if (relationship === 'service') {
    return { key: 'account.access.who.service', name: bundle ?? entry.actor.id };
  }
  return { key: 'account.access.who.unknown' };
}

const WHAT: Record<string, MessageKey> = {
  case: 'account.access.what.case',
  document: 'account.access.what.document',
  account: 'account.access.what.account',
  grant: 'account.access.what.grant',
};

/** The thing acted on, in the person's words. */
export const whatOf = (entry: DataAccessEntry): MessageKey =>
  WHAT[entry.resourceType] ?? 'account.access.what.other';

/** A permission with a `read` segment after the resource is a look; everything else a change (as in the audit rules). */
export const didOf = (entry: DataAccessEntry): MessageKey =>
  entry.permission.split('.').slice(1).includes('read')
    ? 'account.access.did.read'
    : 'account.access.did.write';
