import type { RecordEnvelope } from '@taxfiller/api-types';

/** What a thread says about who owes the next answer and what the caller has not read (AF13, flag `firm.thread_states`). */
export interface ThreadStates {
  /** `us`: the client wrote last; `client`: the firm did; absent on an archived thread. */
  waiting: 'us' | 'client' | null;
  replyDueAt: string | null;
  overdue: boolean;
  unreadForMe: number;
  entityIds: string[];
  attachmentsPending: number;
}

/** The states of a thread, or null while the flag is off (the service then sends none of them). */
export function threadStatesOf(thread: RecordEnvelope): ThreadStates | null {
  const data = thread.data as Record<string, unknown>;
  if (typeof data.unreadForMe !== 'number') return null;
  const waiting = data.waiting === 'us' || data.waiting === 'client' ? data.waiting : null;
  return {
    waiting,
    replyDueAt: typeof data.replyDueAt === 'string' ? data.replyDueAt : null,
    overdue: data.overdue === true,
    unreadForMe: data.unreadForMe,
    entityIds: Array.isArray(data.entityIds)
      ? data.entityIds.filter((id): id is string => typeof id === 'string')
      : [],
    attachmentsPending: typeof data.attachmentsPending === 'number' ? data.attachmentsPending : 0,
  };
}

/** One attachment of a message: a link to the filed document, or a note when it was not filed. */
export interface AttachmentLink {
  /** The document id when it is filed; null when it is kept as type and size only. */
  documentId: string | null;
  mimeType: string;
  sizeBytes: number | null;
}

export function attachmentsOf(messages: RecordEnvelope[]): AttachmentLink[] {
  return messages.flatMap((message) => {
    const list = (message.data as { attachments?: unknown }).attachments;
    if (!Array.isArray(list)) return [];
    return list.map((raw): AttachmentLink => {
      const a = raw as { documentId?: unknown; mimeType?: unknown; sizeBytes?: unknown };
      return {
        documentId: typeof a.documentId === 'string' ? a.documentId : null,
        mimeType: typeof a.mimeType === 'string' ? a.mimeType : 'application/octet-stream',
        sizeBytes: typeof a.sizeBytes === 'number' ? a.sizeBytes : null,
      };
    });
  });
}

/** The entity ids after toggling one tag. */
export function toggled(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

/** `12 KB` style size for an attachment chip. */
export function sizeLabel(bytes: number | null): string {
  if (bytes === null) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
