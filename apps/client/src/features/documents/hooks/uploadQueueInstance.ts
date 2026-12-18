import { sendDocument } from '../../../documents/io';
import { createPersistentStore } from '../../questionnaire/api/persistentStore';
import { UploadQueue, type Uploader, createBlobHolder } from '../model/uploadQueue';

/**
 * The usual way to send a file: no type chosen, the service reads it and sorts it. A file given to
 * a tile carries its type and, when it replaces an unreadable record, that record is removed once
 * the new file is in (a failed delete leaves a stale record, never a lost file).
 */
const sendFile: Uploader = async (api, caseId, file, job, onProgress) => {
  const { signal, docType, replaceId } = job;
  await sendDocument(api, caseId, file, { onProgress, signal, docType });
  if (replaceId) await api.deleteDocument(caseId, replaceId).catch(() => undefined);
};

let queue: UploadQueue | undefined;

/** The app's one queue, on the platform storage; created and restored on first use. */
export function getUploadQueue(): UploadQueue {
  if (!queue) {
    queue = new UploadQueue({
      store: createPersistentStore(),
      blobs: createBlobHolder(),
      upload: sendFile,
    });
    void queue.restore();
  }
  return queue;
}

/** Replaces the queue (tests give it an in-memory store and a fake uploader). */
export function setUploadQueue(next: UploadQueue | undefined): void {
  queue = next;
}
