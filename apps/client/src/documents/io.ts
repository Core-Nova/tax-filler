/**
 * The parts of the documents flow that touch the platform: picking a file and sending it to
 * object storage. Kept apart from logic.ts so that stays pure.
 */
import { Platform } from 'react-native';
import type { Api } from '../api/client';
import type { UploadTicket } from './types';

/** What the picker hands back; on the web it is a real `File`. */
export interface PickedFile {
  name: string;
  type: string;
  size: number;
  blob: Blob;
}

export const canPickFiles = Platform.OS === 'web';

/** A phone or tablet browser: the "Take a photo" option makes sense there. */
export function isMobileWeb(): boolean {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

/**
 * Opens the browser's file chooser. Resolves with null when the user cancels. Must be called
 * from a tap handler, or the browser blocks the chooser.
 */
export function pickFile(options: { capture?: boolean } = {}): Promise<PickedFile | null> {
  if (Platform.OS !== 'web') return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/pdf,image/jpeg,image/png';
    if (options.capture) input.setAttribute('capture', 'environment');
    input.style.display = 'none';
    const done = (file: PickedFile | null) => {
      input.remove();
      resolve(file);
    };
    input.addEventListener('change', () => {
      const f = input.files?.[0];
      done(f ? { name: f.name, type: f.type, size: f.size, blob: f } : null);
    });
    input.addEventListener('cancel', () => done(null));
    document.body.appendChild(input);
    input.click();
  });
}

/** PUT with progress; fetch cannot report upload progress, XHR can. */
export function putWithProgress(
  ticket: Pick<UploadTicket, 'uploadUrl' | 'method' | 'headers'>,
  body: Blob,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(ticket.method || 'PUT', ticket.uploadUrl);
    for (const [name, value] of Object.entries(ticket.headers ?? {})) {
      xhr.setRequestHeader(name, value);
    }
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress((e.loaded / e.total) * 100);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error('upload_failed'));
      }
    };
    xhr.onerror = () => reject(new Error('upload_failed'));
    xhr.onabort = () => reject(new Error('upload_failed'));
    xhr.send(body);
  });
}

/** Register, send, then tell the service to start reading. Returns the document id. */
export async function uploadDocument(
  api: Api,
  caseId: string,
  file: PickedFile,
  docType: string | undefined,
  onProgress: (percent: number) => void,
): Promise<string> {
  const ticket = await api.createDocument(caseId, {
    ...(docType && docType !== 'other' ? { docTypeHint: docType } : {}),
    contentType: file.type,
    size: file.size,
    filename: file.name,
  });
  await putWithProgress(ticket, file.blob, onProgress);
  await api.completeDocument(caseId, ticket.documentId);
  return ticket.documentId;
}

// ---- what the user did in this session ----------------------------------------------------

/**
 * Remembered while the app is open. Scanned documents need none of this: the BFF reports
 * `confirmed` from the proposal status. Typed-by-hand entries still do.
 * TODO: filing-service needs an endpoint that lists items by document (source `typed`), so typed
 * tiles survive a reload; until then they live only here.
 */
export const sessionMemory = {
  typedIds: new Set<string>(),
  typedCounts: {} as Record<string, number>,
  /** First time this client saw a document waiting on the server (epoch ms). */
  firstSeen: {} as Record<string, number>,
  /** When the user last pressed "Try again" on a document (epoch ms). */
  retriedAt: {} as Record<string, number>,
};
