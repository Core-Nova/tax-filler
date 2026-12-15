import type { DocumentRequest, DocumentRequestItem } from '@taxfiller/api-types';
import type { MessageKey } from '../../../i18n/messages';

/** The longest note per requested document (bff.yaml `DocumentRequestCreate`). */
export const NOTE_MAX = 200;

/** Why the client will not send a document; the screen offers "I don't have this" only. */
export type DismissReason = 'dont_have' | 'not_applicable' | 'other';

/** One requested document still waiting, with the request it belongs to. */
export interface OpenItem {
  requestId: string;
  item: DocumentRequestItem;
}

/** A document kind the accountant can tick, with its title in the reader's language. */
export interface Kind {
  docType: string;
  title: string;
}

/** The items the client still has to send, oldest request first: what "Requested by your accountant" lists. */
export function openItems(requests: DocumentRequest[]): OpenItem[] {
  return [...requests]
    .filter((r) => r.status === 'open')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .flatMap((r) =>
      r.items.filter((i) => i.status === 'requested').map((item) => ({ requestId: r.id, item })),
    );
}

/** The kinds the checklist offers: each document type of the case once, in the order the case lists them. */
export function kindsOf(required: { docType: string; title: string }[]): Kind[] {
  const seen = new Set<string>();
  return required.filter((k) => !seen.has(k.docType) && seen.add(k.docType));
}

/** What stops the request from being sent, as a message key; null when it can go. */
export function askProblem(ticked: string[], note: string): MessageKey | null {
  if (ticked.length === 0) return 'requests.ask.none';
  if (note.trim().length > NOTE_MAX) return 'requests.ask.long';
  return null;
}

/** The body of the request: every ticked kind, with the one note (trimmed) on each when there is one. */
export function askBody(ticked: string[], note: string) {
  const text = note.trim();
  return { items: ticked.map((docType) => (text ? { docType, note: text } : { docType })) };
}

/** The body `askBody` builds (bff.yaml `DocumentRequestCreate`). */
export type AskBody = ReturnType<typeof askBody>;

export const STATUS_KEYS: Record<DocumentRequestItem['status'], MessageKey> = {
  requested: 'requests.status.requested',
  received: 'requests.status.received',
  dismissed: 'requests.status.dismissed',
};
