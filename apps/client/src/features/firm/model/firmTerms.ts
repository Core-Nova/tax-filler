import type { LegalAcceptance, RecordEnvelope } from '@taxfiller/api-types';
import { ACCOUNTANT_DOCUMENTS, type AccountantDocumentKey } from '../../legal';

export const asAccountantDocument = (value: string): AccountantDocumentKey | null =>
  ACCOUNTANT_DOCUMENTS.find((key) => key === value) ?? null;

/** The documents a partner can accept now: missing, or a newer version than the one accepted (also ahead of its day). */
export function openDocuments(rows: readonly LegalAcceptance[]): AccountantDocumentKey[] {
  return rows.flatMap((row) => {
    const key = asAccountantDocument(row.document);
    return key && row.acceptedVersion !== row.currentVersion ? [key] : [];
  });
}

interface AcceptingMember {
  userId?: string;
  displayName?: string;
  name?: string;
  membershipId?: string;
}

interface Acceptor {
  /** The signed-in member accepted. */
  you: boolean;
  name?: string;
}

/** Who accepted, from the members; nothing when the account is none of them. */
export function acceptorName(
  members: readonly RecordEnvelope[],
  accountId: string | null,
  memberId: string,
): Acceptor | null {
  if (accountId === null) return null;
  const found = members.find((m) => (m.data as AcceptingMember).userId === accountId);
  if (!found) return null;
  const data = found.data as AcceptingMember;
  const name = data.displayName ?? data.name;
  return { you: (data.membershipId ?? found.id) === memberId, ...(name ? { name } : {}) };
}
